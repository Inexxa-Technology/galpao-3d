using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Portal.Domain.Tenancy;
using Portal.Domain.Users;
using Portal.Infrastructure.Persistence;
using Portal.Web.Models;

namespace Portal.Web.Controllers;

/// <summary>Cadastro de clientes (tenants) — somente o superadmin da plataforma.</summary>
[Authorize(Roles = Roles.SuperAdmin)]
public class ClientesController(PortalDbContext db) : Controller
{
    /// <summary>Cliente interno do superadmin; não aparece na lista.</summary>
    public const string PlataformaCnpj = "00000000000000";

    public async Task<IActionResult> Index() =>
        View(await db.Tenants.AsNoTracking()
            .Include(t => t.Environments)
            .Where(t => t.Cnpj != PlataformaCnpj)
            .OrderBy(t => t.Name).ToListAsync());

    public IActionResult Novo() => View("Form", new ClienteViewModel());

    [HttpPost, ValidateAntiForgeryToken]
    public async Task<IActionResult> Novo(ClienteViewModel m)
    {
        m.Cnpj = Digits(m.Cnpj);
        if (m.Cnpj.Length != 14 && ModelState.GetValidationState(nameof(m.Cnpj)) != Microsoft.AspNetCore.Mvc.ModelBinding.ModelValidationState.Invalid) ModelState.AddModelError(nameof(m.Cnpj), "O CNPJ deve ter 14 dígitos.");
        else if (m.Cnpj == PlataformaCnpj || await db.Tenants.AnyAsync(t => t.Cnpj == m.Cnpj))
            ModelState.AddModelError(nameof(m.Cnpj), "Já existe um cliente com este CNPJ.");
        if (!ModelState.IsValid) return View("Form", m);

        db.Tenants.Add(new Tenant { Name = m.Name.Trim(), Cnpj = m.Cnpj, Active = m.Active });
        await db.SaveChangesAsync();
        TempData["Sucesso"] = "Cliente cadastrado. Agora cadastre o ambiente e os usuários.";
        return RedirectToAction(nameof(Index));
    }

    public async Task<IActionResult> Editar(int id)
    {
        var t = await db.Tenants.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id && x.Cnpj != PlataformaCnpj);
        return t is null ? NotFound() : View("Form", new ClienteViewModel { Id = t.Id, Name = t.Name, Cnpj = t.Cnpj, Active = t.Active });
    }

    [HttpPost, ValidateAntiForgeryToken]
    public async Task<IActionResult> Editar(int id, ClienteViewModel m)
    {
        var t = await db.Tenants.FirstOrDefaultAsync(x => x.Id == id && x.Cnpj != PlataformaCnpj);
        if (t is null) return NotFound();

        m.Cnpj = Digits(m.Cnpj);
        if (m.Cnpj.Length != 14 && ModelState.GetValidationState(nameof(m.Cnpj)) != Microsoft.AspNetCore.Mvc.ModelBinding.ModelValidationState.Invalid) ModelState.AddModelError(nameof(m.Cnpj), "O CNPJ deve ter 14 dígitos.");
        else if (m.Cnpj != t.Cnpj && (m.Cnpj == PlataformaCnpj || await db.Tenants.AnyAsync(x => x.Cnpj == m.Cnpj)))
            ModelState.AddModelError(nameof(m.Cnpj), "Já existe um cliente com este CNPJ.");
        if (!ModelState.IsValid) { m.Id = id; return View("Form", m); }

        t.Name = m.Name.Trim(); t.Cnpj = m.Cnpj; t.Active = m.Active;
        await db.SaveChangesAsync();
        TempData["Sucesso"] = "Cliente atualizado. Sessões já abertas seguem até 5 minutos.";
        return RedirectToAction(nameof(Index));
    }

    private static string Digits(string? s) => new((s ?? "").Where(char.IsDigit).ToArray());
}
