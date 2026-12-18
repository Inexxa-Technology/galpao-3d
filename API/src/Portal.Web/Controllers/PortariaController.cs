using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using Portal.Domain.GateEntries;
using Portal.Domain.Users;
using Portal.Infrastructure.Ln;
using Portal.Web.Models;

namespace Portal.Web.Controllers;

[Authorize(Roles = Roles.PodeRegistrar)]
public class PortariaController(IGateEntryService entries, IOptions<PortariaOptions> options) : Controller
{
    private readonly PortariaOptions _o = options.Value;

    public async Task<IActionResult> Index(CancellationToken ct) => View(await LoadListAsync(ct));

    /// <summary>Fragmento da lista, recarregado periodicamente pela tela.</summary>
    public async Task<IActionResult> Lista(CancellationToken ct) => PartialView("_Lista", await LoadListAsync(ct));

    private const int NotasPorPagina = 10;

    /// <summary>Notas do sistema liberadas e ainda não lidas (fragmento da tela de registrar).</summary>
    public async Task<IActionResult> NotasSistema(int pagina = 1, CancellationToken ct = default) =>
        PartialView("_NotasSistema", new NotasSistemaViewModel
        {
            Pagina = await entries.ListSystemInvoicesAsync(pagina, NotasPorPagina, ct),
        });

    [HttpGet]
    public IActionResult Registrar() => View(new NovoRegistroViewModel());

    [HttpPost, ValidateAntiForgeryToken]
    public async Task<IActionResult> Registrar(NovoRegistroViewModel model, CancellationToken ct)
    {
        model.Placa = LicensePlate.Normalize(model.Placa);
        model.Motorista = model.Motorista?.Trim() ?? "";
        model.Notas = model.Notas
            .Select(n => new NotaLidaViewModel { Chave = NfeAccessKey.Normalize(n.Chave) })
            .Where(n => n.Chave.Length > 0)
            .ToList();

        if (!string.IsNullOrEmpty(model.Placa) && !LicensePlate.IsValid(model.Placa))
            ModelState.AddModelError(nameof(model.Placa), "Placa inválida (ex.: ABC1234 ou ABC1D23).");

        if (model.Notas.Count == 0)
            ModelState.AddModelError(nameof(model.Notas), "Leia ao menos uma NF-e.");

        if (!ModelState.IsValid) return View(model);

        var entry = new NewGateEntry(
            model.Motorista,
            model.Placa,
            model.Notas.Select(n => new ScannedInvoice(n.Chave)).ToList());

        // Sem checagem prévia de chave: o LN (criarRegistro) é a única fonte de verdade (chave que
        // não existe, NF-e já vinculada a outro registro etc.). Se ele recusar por regra de negócio,
        // o formulário volta com tudo preservado, a mensagem no topo e a nota com problema destacada.
        try
        {
            await entries.CheckInAsync(entry, CurrentUser, ct);
        }
        catch (Exception ex) when (ex is InvalidOperationException
                                       or LnApiException { StatusCode: System.Net.HttpStatusCode.UnprocessableEntity })
        {
            var mensagem = ex is LnApiException ln
                ? LnErrorFilter.LnMessage(ln.Body) ?? "O Infor LN recusou o registro."
                : ex.Message;
            ModelState.AddModelError("", mensagem);
            ViewBag.ChavesComProblema = model.Notas
                .Where(n => mensagem.Contains(n.Chave, StringComparison.OrdinalIgnoreCase))
                .Select(n => n.Chave).ToList();
            return View(model);
        }
        TempData["Sucesso"] = $"Registro de portaria salvo: {model.Placa} – {model.Motorista} ({model.Notas.Count} NF-e).";
        return RedirectToAction(nameof(Index));
    }

    /// <summary>Apaga um registro criado errado (vale até o caminhão sair).</summary>
    [HttpPost, ValidateAntiForgeryToken]
    public async Task<IActionResult> Remover(long id, string? placa, CancellationToken ct)
    {
        await entries.DeleteAsync(DateTimeOffset.FromUnixTimeSeconds(id).UtcDateTime, ct);
        TempData["Sucesso"] = $"Registro removido: {placa}. Pode registrar de novo.";
        return RedirectToAction(nameof(Index));
    }

    /// <summary>Libera a saída de um caminhão aprovado. <paramref name="id"/> = chdt (segundos UTC).</summary>
    [HttpPost, ValidateAntiForgeryToken]
    public async Task<IActionResult> Liberar(long id, string? placa, CancellationToken ct)
    {
        // Se o LN recusar (ex.: ainda não aprovado, já liberado), o LnErrorFilter mostra a mensagem.
        await entries.ReleaseAsync(DateTimeOffset.FromUnixTimeSeconds(id).UtcDateTime, CurrentUser, ct);
        TempData["Sucesso"] = $"Saída liberada: {placa}.";
        return RedirectToAction(nameof(Index));
    }

    private string CurrentUser => User.FindFirstValue(ClaimTypes.Email) ?? User.Identity!.Name!;

    private async Task<PortariaListaViewModel> LoadListAsync(CancellationToken ct)
    {
        // 0 = sem limite: os aprovados ficam até a portaria liberar a saída.
        // (1 s depois de 1970, porque o LN trata AprovadosDesde <= 0 como "últimas 12h".)
        var since = _o.HorasAprovadosVisiveis > 0
            ? DateTime.UtcNow.AddHours(-_o.HorasAprovadosVisiveis)
            : DateTime.UnixEpoch.AddSeconds(1);
        var list = await entries.ListForGateAsync(since, ct);
        return new PortariaListaViewModel
        {
            // Aprovados (pode sair) primeiro, depois os que aguardam; mais recentes no topo.
            Registros = list.OrderBy(a => a.Status == GateEntryStatus.Aprovado ? 0 : 1)
                           .ThenByDescending(a => a.ApprovedUtc ?? a.CheckInUtc).ToList(),
            HorasAprovadosVisiveis = _o.HorasAprovadosVisiveis,
            AtualizadoEmUtc = DateTime.UtcNow,
        };
    }
}
