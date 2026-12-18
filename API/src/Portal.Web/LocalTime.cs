using Microsoft.Extensions.Options;

namespace Portal.Web;

/// <summary>Converte UTC (como vem do LN) para o fuso configurado.</summary>
public sealed class LocalTime(IOptions<PortariaOptions> options)
{
    private readonly TimeZoneInfo _tz = TimeZoneInfo.FindSystemTimeZoneById(options.Value.FusoHorario);

    public DateTime FromUtc(DateTime utc) =>
        TimeZoneInfo.ConvertTimeFromUtc(DateTime.SpecifyKind(utc, DateTimeKind.Utc), _tz);

    public string Format(DateTime? utc) => utc is { } d ? FromUtc(d).ToString("dd/MM/yyyy HH:mm") : "";
    public string Hour(DateTime? utc) => utc is { } d ? FromUtc(d).ToString("HH:mm") : "";
}
