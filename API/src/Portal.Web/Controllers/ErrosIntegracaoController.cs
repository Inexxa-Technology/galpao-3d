using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Portal.Domain.Integration;
using Portal.Domain.Users;
using Portal.Infrastructure.Persistence;

namespace Portal.Web.Controllers;

/// <summary>Erros de chamadas ao ION/LN, para os desenvolvedores — somente superadmin.</summary>
[Authorize(Roles = Roles.SuperAdmin)]
public class ErrosIntegracaoController(PortalDbContext db) : Controller
{
    private const int PorPagina = 50;

    public async Task<IActionResult> Index(int? tenantId, string? origem, string? busca, int pagina = 1)
    {
        var q = db.IntegrationErrors.AsNoTracking().AsQueryable();
        if (tenantId is not null) q = q.Where(e => e.TenantId == tenantId);
        if (!string.IsNullOrEmpty(origem)) q = q.Where(e => e.Source == origem);
        if (!string.IsNullOrWhiteSpace(busca))
        {
            var b = busca.Trim();
            q = q.Where(e => e.Message.Contains(b) || e.Operation.Contains(b) || e.UserEmail.Contains(b)
                             || e.Detail.Contains(b) || e.Id.ToString() == b.TrimStart('#'));
        }

        var total = await q.CountAsync();
        pagina = Math.Max(1, pagina);
        var itens = await q.OrderByDescending(e => e.OccurredUtc).ThenByDescending(e => e.Id)
            .Skip((pagina - 1) * PorPagina).Take(PorPagina).ToListAsync();

        ViewBag.Clientes = await db.Tenants.AsNoTracking().OrderBy(t => t.Name)
            .Select(t => new { t.Id, t.Name }).ToListAsync();
        ViewBag.TenantId = tenantId; ViewBag.Origem = origem; ViewBag.Busca = busca;
        ViewBag.Pagina = pagina; ViewBag.Paginas = Math.Max(1, (int)Math.Ceiling(total / (double)PorPagina));
        ViewBag.Total = total;
        return View(itens);
    }

    public async Task<IActionResult> Detalhe(long id)
    {
        var e = await db.IntegrationErrors.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id);
        return e is null ? NotFound() : View(e);
    }
}
