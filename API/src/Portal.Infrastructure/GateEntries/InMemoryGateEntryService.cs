using System.Collections.Concurrent;
using Portal.Domain.GateEntries;
using Portal.Domain.Tenancy;

namespace Portal.Infrastructure.GateEntries;

/// <summary>Substituto do LN em memória, separado por ambiente. Só para desenvolvimento.</summary>
public sealed class InMemoryGateEntryService(InMemoryGateEntryStore store, ITenantContext tenant) : IGateEntryService
{
    private ConcurrentDictionary<DateTime, GateEntry> Data => store.For(tenant.Current.Id);

    public Task<IReadOnlyList<GateEntry>> ListForGateAsync(DateTime approvedSinceUtc, CancellationToken ct)
    {
        SimulateFiscal();
        return Result(Data.Values.Where(a => a.Status == GateEntryStatus.NaPortaria
                                             || (a.Status == GateEntryStatus.Aprovado && a.ApprovedUtc >= approvedSinceUtc)));
    }

    /// <summary>
    /// Só para desenvolvimento: imita o Fiscal do LN. Passados alguns segundos, as notas que
    /// estavam abertas (em verificação) são liberadas e, sem nenhuma pendente, a capa fica Aprovada.
    /// </summary>
    private void SimulateFiscal()
    {
        var limite = DateTime.UtcNow.AddSeconds(-SimulatedFiscalSeconds);
        foreach (var a in Data.Values.Where(a => a.Status == GateEntryStatus.NaPortaria && a.CheckInUtc <= limite))
        {
            foreach (var n in a.Invoices.Where(n => n.Status == GateInvoiceStatus.EmVerificacao))
                n.Status = GateInvoiceStatus.Aprovada;
            CloseCover(a, "LN (simulado)");
        }
    }

    private const int SimulatedFiscalSeconds = 20;

    /// <summary>Como o LN: sem nota em verificação, a capa fica Aprovada e o caminhão pode sair.</summary>
    private static void CloseCover(GateEntry a, string by)
    {
        if (a.Status != GateEntryStatus.NaPortaria) return;
        if (a.Invoices.Any(n => n.Status == GateInvoiceStatus.EmVerificacao)) return;
        a.Status = GateEntryStatus.Aprovado;
        a.ApprovedUtc = DateTime.UtcNow;
        a.ApprovedBy = by;
    }

    public Task DeleteAsync(DateTime checkInUtc, CancellationToken ct)
    {
        if (!Data.TryGetValue(checkInUtc, out var a))
            throw new InvalidOperationException("Registro de portaria não encontrado.");
        if (a.Status == GateEntryStatus.Saiu)
            throw new InvalidOperationException("Só é possível remover registros de caminhões que ainda não saíram.");
        Data.TryRemove(checkInUtc, out _);
        return Task.CompletedTask;
    }

    public Task<PageOf<SystemInvoice>> ListSystemInvoicesAsync(int page, int pageSize, CancellationToken ct)
    {
        if (page < 1) page = 1;
        var usadas = Data.Values.SelectMany(a => a.Invoices).Select(i => i.AccessKey).ToHashSet();
        var todas = FakeInvoices.All
            .Where(n => n.Fiscal == FakeFiscal.Liberada && !usadas.Contains(n.Key))
            .Select(n => new SystemInvoice(n.Key, n.Cnpj, n.Company, n.Number, n.ExitUtc))
            .ToList();
        var itens = todas.Skip((page - 1) * pageSize).Take(pageSize).ToList();
        return Task.FromResult(new PageOf<SystemInvoice>(itens, page, todas.Count > page * pageSize));
    }

    public Task<GateEntry?> GetAsync(DateTime checkInUtc, CancellationToken ct) =>
        Task.FromResult(Data.GetValueOrDefault(checkInUtc));

    public Task<DateTime> CheckInAsync(NewGateEntry entry, string checkedInBy, CancellationToken ct)
    {
        // Mesma conferência de criarRegistro no LN: todas as chaves precisam existir
        // (aberta, liberada ou rejeitada, todas entram) antes de gravar qualquer coisa.
        foreach (var chave in entry.Invoices.Select(i => i.AccessKey))
        {
            if (FakeInvoices.Find(chave) is null)
                throw new InvalidOperationException(
                    $"NF-e {chave} não encontrada no sistema. Confira a chave digitada ou aguarde a importação.");
        }

        var jaUsadas = Data.Values.SelectMany(a => a.Invoices).Select(i => i.AccessKey).ToHashSet();
        foreach (var chave in entry.Invoices.Select(i => i.AccessKey))
        {
            if (!jaUsadas.Add(chave))
                throw new InvalidOperationException($"NF-e {chave} já está vinculada a outro registro de portaria.");
        }

        var chdt = LnTime.FromId(DateTimeOffset.UtcNow.ToUnixTimeSeconds());
        var entity = new GateEntry
        {
            CheckInUtc = chdt,
            Status = GateEntryStatus.NaPortaria,
            DriverName = entry.DriverName,
            LicensePlate = entry.LicensePlate,
            CheckedInBy = checkedInBy,
            Invoices = entry.Invoices.Select(i => new GateEntryInvoice
            {
                CheckInUtc = chdt,
                AccessKey = i.AccessKey,
                Number = FakeInvoices.Find(i.AccessKey)!.Number,
                Status = FakeInvoices.Find(i.AccessKey)!.Fiscal switch
                {
                    FakeFiscal.Liberada => GateInvoiceStatus.Aprovada,
                    FakeFiscal.Rejeitada => GateInvoiceStatus.Rejeitada,
                    _ => GateInvoiceStatus.EmVerificacao,
                },
            }).ToList(),
        };
        if (!Data.TryAdd(chdt, entity))
            throw new InvalidOperationException("Já existe um registro neste segundo. Tente novamente.");
        CloseCover(entity, "Sistema");
        return Task.FromResult(chdt);
    }

    public Task ReleaseAsync(DateTime checkInUtc, string releasedBy, CancellationToken ct)
    {
        // Mesmas regras de liberarSaida no LN.
        if (!Data.TryGetValue(checkInUtc, out var a))
            throw new InvalidOperationException("Registro de portaria não encontrado.");
        if (a.Status == GateEntryStatus.Saiu)
            throw new InvalidOperationException("A saída deste caminhão já foi liberada.");
        if (a.Status != GateEntryStatus.Aprovado)
            throw new InvalidOperationException("Este registro ainda não foi aprovado: o caminhão não pode sair.");

        a.Status = GateEntryStatus.Saiu;
        a.ReleasedUtc = LnTime.FromId(DateTimeOffset.UtcNow.ToUnixTimeSeconds());
        a.ReleasedBy = releasedBy;
        return Task.CompletedTask;
    }

    private static Task<IReadOnlyList<GateEntry>> Result(IEnumerable<GateEntry> items) =>
        Task.FromResult<IReadOnlyList<GateEntry>>(items.OrderByDescending(a => a.CheckInUtc).ToList());
}

public sealed class InMemoryGateEntryStore
{
    private readonly ConcurrentDictionary<int, ConcurrentDictionary<DateTime, GateEntry>> _byEnv = new();
    public ConcurrentDictionary<DateTime, GateEntry> For(int envId) => _byEnv.GetOrAdd(envId, _ => new());
}

internal enum FakeFiscal { Liberada, Aberta, Rejeitada }

internal sealed record FakeInvoice(string Key, string Cnpj, string Company, string Number, DateTime ExitUtc, FakeFiscal Fiscal);

/// <summary>Notas de btnfe100 simuladas (só desenvolvimento): chaves e números previsíveis para testar as telas.</summary>
internal static class FakeInvoices
{
    // 60 notas: a cada 13ª fica Aberta e a cada 11ª, Rejeitada (as demais, Liberadas).
    // Chave = 25 dígitos fixos + número da nota com 9 dígitos + 10 dígitos fixos (44 no total).
    public static readonly IReadOnlyList<FakeInvoice> All = Enumerable.Range(1, 60).Select(i =>
    {
        var number = (1000 + i).ToString();
        var key = "3526121234567800019555001" + number.PadLeft(9, '0') + "1123456789";
        var fiscal = i % 13 == 0 ? FakeFiscal.Aberta : i % 11 == 0 ? FakeFiscal.Rejeitada : FakeFiscal.Liberada;
        return new FakeInvoice(key, "12345678000195", $"Fornecedor {(i % 4) + 1} Ltda", number,
            DateTime.UtcNow.Date.AddHours(-i), fiscal);
    }).ToList();

    public static FakeInvoice? Find(string key) => All.FirstOrDefault(n => n.Key == key);
}
