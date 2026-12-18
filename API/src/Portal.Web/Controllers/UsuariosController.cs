using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Portal.Domain.Users;
using Portal.Infrastructure.Persistence;
using Portal.Web.Models;
using Portal.Web.Tenancy;

namespace Portal.Web.Controllers;

/// <summary>
/// Usuários de um cliente. SuperAdmin escolhe o cliente; o Administrador do cliente
/// só enxerga e altera o próprio cliente.
/// </summary>
[Authorize(Roles = Roles.PodeGerenciarUsuarios)]
public class UsuariosController(PortalDbContext db, IPasswordHasher<PortalUser> hasher) : Controller
{
    private bool EhSuper => User.IsInRole(Roles.SuperAdmin);

    private int? TenantDoAdmin =>
        int.TryParse(User.FindFirstValue(PortalClaims.TenantId), out var id) ? id : null;

    /// <summary>Cliente alvo: o do próprio Administrador, ou o informado (superadmin).</summary>
    private int? ResolveTenant(int? tenantId) => EhSuper ? tenantId : TenantDoAdmin;

    public async Task<IActionResult> Index(int? tenantId)
    {
        var tid = ResolveTenant(tenantId);
        if (tid is null) return RedirectToAction("Index", "Clientes");

        var tenant = await db.Tenants.AsNoTracking().FirstOrDefaultAsync(t => t.Id == tid);
        if (tenant is null) return NotFound();

        ViewBag.Tenant = tenant;
        return View(await db.Users.AsNoTracking().Where(u => u.TenantId == tid).OrderBy(u => u.Name).ToListAsync());
    }

    public async Task<IActionResult> Novo(int? tenantId)
    {
        var t = await TenantAsync(tenantId);
        return t is null ? NotFound() : View("Form", new UsuarioViewModel { TenantId = t.Id, TenantName = t.Name });
    }

    [HttpPost, ValidateAntiForgeryToken]
    public async Task<IActionResult> Novo(int? tenantId, UsuarioViewModel m)
    {
        var t = await TenantAsync(tenantId);
        if (t is null) return NotFound();
        m.TenantId = t.Id; m.TenantName = t.Name;
        m.Email = (m.Email ?? "").Trim().ToLowerInvariant();

        if (string.IsNullOrWhiteSpace(m.Senha)) ModelState.AddModelError(nameof(m.Senha), "Informe a senha.");
        ValidateRole(m);
        if (await db.Users.AnyAsync(u => u.Email == m.Email))
            ModelState.AddModelError(nameof(m.Email), "Já existe um usuário com este e-mail.");
        if (!ModelState.IsValid) return View("Form", m);

        var user = new PortalUser { TenantId = t.Id, Email = m.Email, Name = m.Name.Trim(), Role = m.Role, Active = m.Active };
        user.PasswordHash = hasher.HashPassword(user, m.Senha!);
        db.Users.Add(user);
        await db.SaveChangesAsync();
        TempData["Sucesso"] = "Usuário cadastrado.";
        return RedirectToAction(nameof(Index), new { tenantId = t.Id });
    }

    public async Task<IActionResult> Editar(int id)
    {
        var u = await FindUserAsync(id, track: false);
        if (u is null) return NotFound();
        return View("Form", new UsuarioViewModel
        {
            Id = u.Id, TenantId = u.TenantId, TenantName = u.Tenant!.Name,
            Name = u.Name, Email = u.Email, Role = u.Role, Active = u.Active
        });
    }

    [HttpPost, ValidateAntiForgeryToken]
    public async Task<IActionResult> Editar(int id, UsuarioViewModel m)
    {
        var u = await FindUserAsync(id, track: true);
        if (u is null) return NotFound();
        m.Id = u.Id; m.TenantId = u.TenantId; m.TenantName = u.Tenant!.Name;
        m.Email = (m.Email ?? "").Trim().ToLowerInvariant();

        var self = u.Id.ToString() == User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (self && !m.Active) ModelState.AddModelError(nameof(m.Active), "Você não pode desativar o próprio usuário.");
        if (self && m.Role != u.Role) ModelState.AddModelError(nameof(m.Role), "Você não pode alterar o próprio perfil.");
        if (u.Role != m.Role) ValidateRole(m);
        if (m.Email != u.Email && await db.Users.AnyAsync(x => x.Email == m.Email))
            ModelState.AddModelError(nameof(m.Email), "Já existe um usuário com este e-mail.");
        if (!ModelState.IsValid) return View("Form", m);

        u.Name = m.Name.Trim(); u.Email = m.Email; u.Role = m.Role; u.Active = m.Active;
        if (!string.IsNullOrWhiteSpace(m.Senha)) u.PasswordHash = hasher.HashPassword(u, m.Senha);
        await db.SaveChangesAsync();
        TempData["Sucesso"] = "Usuário atualizado.";
        return RedirectToAction(nameof(Index), new { tenantId = u.TenantId });
    }

    /// <summary>Só o superadmin cria superadmins, e só no cliente interno da plataforma.</summary>
    private void ValidateRole(UsuarioViewModel m)
    {
        if (m.Role == UserRole.SuperAdmin)
            ModelState.AddModelError(nameof(m.Role), "Este perfil não pode ser atribuído por aqui.");
    }

    private async Task<Portal.Domain.Tenancy.Tenant?> TenantAsync(int? tenantId)
    {
        var tid = ResolveTenant(tenantId);
        return tid is null ? null : await db.Tenants.AsNoTracking().FirstOrDefaultAsync(t => t.Id == tid);
    }

    private async Task<PortalUser?> FindUserAsync(int id, bool track)
    {
        var q = track ? db.Users.AsQueryable() : db.Users.AsNoTracking();
        var u = await q.Include(x => x.Tenant).FirstOrDefaultAsync(x => x.Id == id);
        if (u is null) return null;
        if (!EhSuper && u.TenantId != TenantDoAdmin) return null;      // outro cliente
        if (!EhSuper && u.Role == UserRole.SuperAdmin) return null;
        return u;
    }
}
