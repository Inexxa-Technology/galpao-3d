namespace Portal.Domain.GateEntries;

public record NewGateEntry(
    string DriverName,
    string LicensePlate,
    IReadOnlyList<ScannedInvoice> Invoices);

public record ScannedInvoice(string AccessKey);

/// <summary>Nota liberada em btnfe100, disponível para ler na portaria.</summary>
public record SystemInvoice(string AccessKey, string Cnpj, string CompanyName, string Number, DateTime? ExitUtc);

/// <summary>Uma página de resultados; <see cref="HasNext"/> diz se existe uma página seguinte.</summary>
public record PageOf<T>(IReadOnlyList<T> Items, int Page, bool HasNext);

/// <summary>Operações de negócio dos registros de portaria (persistidas no Infor LN).</summary>
public interface IGateEntryService
{
    /// <summary>Registros Na Portaria + aprovados (ainda sem saída) a partir de <paramref name="approvedSinceUtc"/>.</summary>
    Task<IReadOnlyList<GateEntry>> ListForGateAsync(DateTime approvedSinceUtc, CancellationToken ct = default);

    Task<GateEntry?> GetAsync(DateTime checkInUtc, CancellationToken ct = default);

    /// <summary>Cria o registro (stat=1) e notas numa única requisição. Retorna o chdt gerado.</summary>
    Task<DateTime> CheckInAsync(NewGateEntry entry, string checkedInBy, CancellationToken ct = default);

    /// <summary>
    /// Apaga um registro criado errado, enquanto o caminhão não saiu. Desfaz antes a leitura
    /// das notas no LN (a confirmação já enviada à SEFAZ não é desfeita).
    /// </summary>
    Task DeleteAsync(DateTime checkInUtc, CancellationToken ct = default);

    /// <summary>Notas liberadas e ainda não lidas na portaria, paginadas (página a partir de 1).</summary>
    Task<PageOf<SystemInvoice>> ListSystemInvoicesAsync(int page, int pageSize, CancellationToken ct = default);

    /// <summary>Libera a saída de um registro aprovado (stat=4). O LN recusa se não estiver aprovado.</summary>
    Task ReleaseAsync(DateTime checkInUtc, string releasedBy, CancellationToken ct = default);
}
