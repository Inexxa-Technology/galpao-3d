using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Portal.Domain.Tenancy;
using Portal.Domain.Users;
using Portal.Infrastructure.Persistence;
using Portal.Web.Models;
using Portal.Web.Tenancy;

namespace Portal.Web.Controllers;

[AllowAnonymous]
public class AccountController(PortalDbContext db, IPasswordHasher<PortalUser> hasher) : Controller
{
    /// <summary>Guarda o tenant ION do último login de cliente, para o redirecionamento ao expirar a sessão.</summary>
    public const string TenantCookie = "portal.tenant";

    /// <summary>
    /// Única porta de entrada. /Entrar/{tenant ION}: cliente (cliente e ambiente fixos pela URL).
    /// /Entrar sem tenant: login da plataforma (só superadmin).
    /// </summary>
    [HttpGet("Entrar/{ionTenant?}")]
    public async Task<IActionResult> Entrar(string? ionTenant, string? returnUrl)
    {
        if (string.IsNullOrEmpty(ionTenant))
            return View("Login", new LoginViewModel { ReturnUrl = returnUrl });

        var env = await AmbientePorTenantAsync(ionTenant);
        if (env is null) return NotFound();
        return View("Login", new LoginViewModel { Ambiente = env.Kind, IonTenant = env.IonTenantId, ClienteNome = env.Tenant!.Name, ReturnUrl = returnUrl });
    }

    /// <summary>Endereço antigo: mantido só como redirecionamento.</summary>
    [HttpGet("Account/Login")]
    public IActionResult LoginAntigo(string? returnUrl) => RedirectToAction(nameof(Entrar), new { returnUrl });

    private Task<TenantEnvironment?> AmbientePorTenantAsync(string ionTenant) =>
        db.Environments.AsNoTracking().Include(e => e.Tenant)
            .FirstOrDefaultAsync(e => e.IonTenantId == ionTenant && e.Active && e.Tenant!.Active);

    [HttpPost("Entrar"), ValidateAntiForgeryToken]
    public async Task<IActionResult> Login(LoginViewModel model)
    {
        // Em acesso por link, o nome do cliente exibido vem sempre do banco, não do formulário.
        var porLink = !string.IsNullOrEmpty(model.IonTenant);
        TenantEnvironment? envDoLink = porLink ? await AmbientePorTenantAsync(model.IonTenant!) : null;
        if (porLink && envDoLink is null) return NotFound();
        if (envDoLink is not null) { model.ClienteNome = envDoLink.Tenant!.Name; model.Ambiente = envDoLink.Kind; }

        if (!ModelState.IsValid) return View(model);

        var user = await db.Users.Include(u => u.Tenant)
            .FirstOrDefaultAsync(u => u.Email == model.Email.Trim().ToLower());

        // Cliente: só pelo link do seu tenant+ambiente. Sem link: só o superadmin.
        var perfilOk = envDoLink is null
            ? user?.Role == UserRole.SuperAdmin
            : user?.Role != UserRole.SuperAdmin && user?.TenantId == envDoLink.TenantId;
        var ok = user is { Active: true, Tenant.Active: true }
                 && perfilOk
                 && hasher.VerifyHashedPassword(user, user.PasswordHash, model.Senha) != PasswordVerificationResult.Failed;
        if (!ok)
        {
            ModelState.AddModelError("", "E-mail ou senha inválidos.");
            return View(model);
        }

        var env = envDoLink;

        var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, user!.Id.ToString()),
            new(ClaimTypes.Name, user.Name),
            new(ClaimTypes.Email, user.Email),
            new(ClaimTypes.Role, user.Role.ToString()),
            new(PortalClaims.TenantId, user.TenantId.ToString()),
            new(PortalClaims.TenantName, user.Tenant!.Name),
        };
        if (env is not null)
        {
            claims.Add(new(PortalClaims.EnvironmentId, env.Id.ToString()));
            claims.Add(new(PortalClaims.EnvironmentKind, env.Kind.ToString()));
            claims.Add(new(PortalClaims.IonTenant, env.IonTenantId));
        }
        // Lembra o tenant do cliente para mandá-lo de volta ao link dele quando a sessão expirar.
        if (env is not null)
            Response.Cookies.Append(TenantCookie, env.IonTenantId, new CookieOptions
            {
                HttpOnly = true, SameSite = SameSiteMode.Lax, Secure = Request.IsHttps,
                Expires = DateTimeOffset.UtcNow.AddDays(365), IsEssential = true
            });
        else
            Response.Cookies.Delete(TenantCookie);

        var identity = new ClaimsIdentity(claims, CookieAuthenticationDefaults.AuthenticationScheme);
        await HttpContext.SignInAsync(new ClaimsPrincipal(identity));

        return Url.IsLocalUrl(model.ReturnUrl) ? Redirect(model.ReturnUrl) : RedirectToAction("Index", "Home");
    }

    [HttpPost, ValidateAntiForgeryToken]
    public async Task<IActionResult> Logout()
    {
        // Cliente volta ao link do próprio tenant; superadmin, ao login da plataforma.
        var ionTenant = User.FindFirst(PortalClaims.IonTenant)?.Value;
        await HttpContext.SignOutAsync();
        return ionTenant is null ? RedirectToAction(nameof(Entrar)) : RedirectToAction(nameof(Entrar), new { ionTenant });
    }

    public IActionResult AcessoNegado() => View();
}
