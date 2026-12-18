using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Options;
using Portal.Domain.Security;
using Portal.Domain.Tenancy;
using Portal.Domain.Users;
using Portal.Infrastructure.GateEntries;
using Portal.Infrastructure.Ion;
using Portal.Infrastructure.Persistence;
using Portal.Web.Models;

namespace Portal.Web.Controllers;

/// <summary>Ambientes (DEV/HML/PRD) de um cliente, a partir do .ionapi — somente superadmin.</summary>
[Authorize(Roles = Roles.SuperAdmin)]
public class AmbientesController(
    PortalDbContext db,
    ISecretProtector protector,
    IonTokenProvider tokens,
    IonConnectionTester tester,
    IMemoryCache cache,
    IOptions<LnGateEntryOptions> lnOptions) : Controller
{
    public async Task<IActionResult> Novo(int tenantId)
    {
        var t = await db.Tenants.AsNoTracking().FirstOrDefaultAsync(x => x.Id == tenantId);
        if (t is null) return NotFound();
        return View("Form", new AmbienteViewModel { TenantId = t.Id, TenantName = t.Name });
    }

    [HttpPost, ValidateAntiForgeryToken]
    public async Task<IActionResult> Novo(int tenantId, AmbienteViewModel m)
    {
        var t = await db.Tenants.AsNoTracking().FirstOrDefaultAsync(x => x.Id == tenantId);
        if (t is null) return NotFound();
        m.TenantId = t.Id; m.TenantName = t.Name;

        if (await db.Environments.AnyAsync(e => e.TenantId == tenantId && e.Kind == m.Kind))
            ModelState.AddModelError(nameof(m.Kind), "Este cliente já tem um ambiente deste tipo.");
        if (m.IonApi is null) ModelState.AddModelError(nameof(m.IonApi), "Envie o arquivo .ionapi.");

        var env = new TenantEnvironment { TenantId = tenantId, Kind = m.Kind, LnCompany = (m.LnCompany ?? "").Trim(), Active = m.Active };
        if (ModelState.IsValid && !await TryImportAsync(m, env)) return View("Form", m);
        if (ModelState.IsValid && await db.Environments.AnyAsync(x => x.IonTenantId == env.IonTenantId))
            ModelState.AddModelError(nameof(m.IonApi), $"O tenant ION {env.IonTenantId} já está cadastrado em outro ambiente.");
        if (!ModelState.IsValid) return View("Form", m);

        db.Environments.Add(env);
        await db.SaveChangesAsync();
        TempData["Sucesso"] = "Ambiente cadastrado. Use \"Testar conexão\" para validar.";
        return RedirectToAction("Index", "Clientes");
    }

    public async Task<IActionResult> Editar(int id)
    {
        var e = await db.Environments.AsNoTracking().Include(x => x.Tenant).FirstOrDefaultAsync(x => x.Id == id);
        return e is null ? NotFound() : View("Form", ToModel(e));
    }

    [HttpPost, ValidateAntiForgeryToken]
    public async Task<IActionResult> Editar(int id, AmbienteViewModel m)
    {
        var env = await db.Environments.Include(x => x.Tenant).FirstOrDefaultAsync(x => x.Id == id);
        if (env is null) return NotFound();

        var credenciaisMudaram = false;
        if (ModelState.IsValid)
        {
            if (m.IonApi is not null)
            {
                if (!await TryImportAsync(m, env)) { Fill(m, env); return View("Form", m); }
                if (await db.Environments.AnyAsync(x => x.IonTenantId == env.IonTenantId && x.Id != env.Id))
                {
                    ModelState.AddModelError(nameof(m.IonApi), $"O tenant ION {env.IonTenantId} já está cadastrado em outro ambiente.");
                    Fill(m, env); return View("Form", m);
                }
                credenciaisMudaram = true;
            }
            env.LnCompany = (m.LnCompany ?? "").Trim();
            env.Active = m.Active;
            await db.SaveChangesAsync();

            cache.Remove($"tenant-env:{env.Id}");
            if (credenciaisMudaram) tokens.Reset(env.Id);

            TempData["Sucesso"] = "Ambiente atualizado.";
            return RedirectToAction("Index", "Clientes");
        }

        Fill(m, env);
        return View("Form", m);
    }

    [HttpPost, ValidateAntiForgeryToken]
    public async Task<IActionResult> Testar(int id, CancellationToken ct)
    {
        var env = await db.Environments.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id, ct);
        if (env is null) return NotFound();

        var r = await tester.TestAsync(env, lnOptions.Value.FunctionPath, ct);
        TempData[r.LnOk ? "Sucesso" : "Erro"] = $"Teste de conexão: {r.Message}";
        return RedirectToAction("Index", "Clientes");
    }

    /// <summary>Lê o .ionapi enviado e copia para o ambiente (cs e sask criptografados).</summary>
    private async Task<bool> TryImportAsync(AmbienteViewModel m, TenantEnvironment env)
    {
        try
        {
            using var reader = new StreamReader(m.IonApi!.OpenReadStream());
            var file = IonApiFile.Parse(await reader.ReadToEndAsync());
            if (string.IsNullOrWhiteSpace(file.ClientId) || string.IsNullOrWhiteSpace(file.ProviderUrl)
                || string.IsNullOrWhiteSpace(file.IonApiUrl) || string.IsNullOrWhiteSpace(file.TenantId))
                throw new InvalidDataException("O .ionapi está incompleto (faltam ti, ci, pu ou iu).");
            file.ApplyTo(env, protector);
            return true;
        }
        catch (Exception ex) when (ex is InvalidDataException or System.Text.Json.JsonException)
        {
            ModelState.AddModelError(nameof(m.IonApi), "Arquivo .ionapi inválido: " + ex.Message);
            return false;
        }
    }

    private static AmbienteViewModel ToModel(TenantEnvironment e)
    {
        var m = new AmbienteViewModel { Id = e.Id, Kind = e.Kind, LnCompany = e.LnCompany, Active = e.Active };
        Fill(m, e);
        return m;
    }

    private static void Fill(AmbienteViewModel m, TenantEnvironment e)
    {
        m.Id = e.Id; m.TenantId = e.TenantId; m.TenantName = e.Tenant?.Name ?? "";
        m.Kind = e.Kind; m.Existente = true;
        m.IonTenantId = e.IonTenantId; m.ClientId = e.ClientId;
        m.ServiceAccessKey = e.ServiceAccessKey; m.ApiBaseUrl = e.ApiBaseUrl;
    }
}
