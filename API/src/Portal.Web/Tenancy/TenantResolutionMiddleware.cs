using Microsoft.AspNetCore.Authentication;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Portal.Domain.Tenancy;
using Portal.Infrastructure.Persistence;

namespace Portal.Web.Tenancy;

/// <summary>
/// Lê o ambiente das claims e carrega o <see cref="TenantEnvironment"/> (cache de 5 min).
/// Se o cliente/ambiente foi desativado, encerra a sessão.
/// </summary>
public sealed class TenantResolutionMiddleware(RequestDelegate next)
{
    public async Task InvokeAsync(HttpContext http, TenantContext tenant, PortalDbContext db, IMemoryCache cache)
    {
        if (http.User.Identity?.IsAuthenticated == true
            && int.TryParse(http.User.FindFirst(PortalClaims.EnvironmentId)?.Value, out var envId))
        {
            var env = await cache.GetOrCreateAsync($"tenant-env:{envId}", e =>
            {
                e.AbsoluteExpirationRelativeToNow = TimeSpan.FromMinutes(5);
                return db.Environments.AsNoTracking()
                    .Include(x => x.Tenant)
                    .FirstOrDefaultAsync(x => x.Id == envId && x.Active && x.Tenant!.Active);
            });

            if (env is null)
            {
                await http.SignOutAsync();
                var tenantCookie = http.Request.Cookies[Portal.Web.Controllers.AccountController.TenantCookie];
                http.Response.Redirect(string.IsNullOrEmpty(tenantCookie) ? "/Entrar" : $"/Entrar/{Uri.EscapeDataString(tenantCookie)}");
                return;
            }
            tenant.Set(env);
        }

        await next(http);
    }
}
