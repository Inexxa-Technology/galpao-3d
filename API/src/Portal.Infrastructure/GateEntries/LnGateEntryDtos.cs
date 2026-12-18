using System.Text.Json.Serialization;
using Portal.Domain.GateEntries;

namespace Portal.Infrastructure.GateEntries;

// Contrato das funções de txnxxdll0010 (ver ln/txnxxdll0010).

internal sealed class GateEntryDto
{
    /// <summary>chdt em segundos UTC desde 1970: chave do registro.</summary>
    [JsonPropertyName("Id")] public long Id { get; set; }
    [JsonPropertyName("Status")] public int Status { get; set; }
    [JsonPropertyName("Motorista")] public string Motorista { get; set; } = "";
    [JsonPropertyName("Placa")] public string Placa { get; set; } = "";
    [JsonPropertyName("RegistradoPor")] public string RegistradoPor { get; set; } = "";
    [JsonPropertyName("Data_Hora_Aprovacao")] public DateTimeOffset? DataHoraAprovacao { get; set; }
    [JsonPropertyName("AprovadoPor")] public string? AprovadoPor { get; set; }
    [JsonPropertyName("Data_Hora_Saida")] public DateTimeOffset? DataHoraSaida { get; set; }
    [JsonPropertyName("LiberadoPor")] public string? LiberadoPor { get; set; }
    [JsonPropertyName("Notas")] public List<InvoiceDto>? Notas { get; set; }
    [JsonPropertyName("Encontrado")] public bool? Encontrado { get; set; }

    public GateEntry ToDomain()
    {
        var chdt = LnTime.FromId(Id);
        return new GateEntry
        {
            CheckInUtc = chdt,
            Status = (GateEntryStatus)Status,
            DriverName = Motorista,
            LicensePlate = Placa,
            CheckedInBy = RegistradoPor,
            ApprovedUtc = DataHoraAprovacao?.UtcDateTime,
            ApprovedBy = AprovadoPor,
            ReleasedUtc = DataHoraSaida?.UtcDateTime,
            ReleasedBy = LiberadoPor,
            Invoices = Notas?.Select(n => new GateEntryInvoice
            {
                CheckInUtc = chdt,
                AccessKey = n.Chave,
                Number = n.Numero ?? "",
                Status = Enum.IsDefined((GateInvoiceStatus)n.Status) ? (GateInvoiceStatus)n.Status : GateInvoiceStatus.EmVerificacao,
            }).ToList() ?? [],
        };
    }
}

internal sealed class InvoiceDto
{
    [JsonPropertyName("Chave")] public string Chave { get; set; } = "";
    [JsonPropertyName("Numero")] public string? Numero { get; set; }
    /// <summary>1 Em verificação, 2 Aprovada, 3 Rejeitada.</summary>
    [JsonPropertyName("Status")] public int Status { get; set; } = 1;
}

internal sealed class SystemInvoiceDto
{
    [JsonPropertyName("Chave")] public string Chave { get; set; } = "";
    [JsonPropertyName("Cnpj")] public string? Cnpj { get; set; }
    [JsonPropertyName("RazaoSocial")] public string? RazaoSocial { get; set; }
    [JsonPropertyName("Numero")] public string? Numero { get; set; }
    [JsonPropertyName("Data_Hora_Saida")] public DateTimeOffset? DataHoraSaida { get; set; }

    public SystemInvoice ToDomain() =>
        new(Chave, Cnpj ?? "", RazaoSocial ?? "", Numero ?? "", DataHoraSaida?.UtcDateTime);
}

/// <summary>O LN trabalha com datas UTC em segundos desde 1970; as entradas vão como texto.</summary>
internal static class LnTime
{
    public static DateTime FromId(long seconds) => DateTimeOffset.FromUnixTimeSeconds(seconds).UtcDateTime;

    public static string ToLn(DateTime utc) =>
        new DateTimeOffset(DateTime.SpecifyKind(utc.ToUniversalTime(), DateTimeKind.Utc))
            .ToUnixTimeSeconds().ToString(System.Globalization.CultureInfo.InvariantCulture);
}
