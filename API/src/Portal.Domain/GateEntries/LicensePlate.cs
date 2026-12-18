using System.Text.RegularExpressions;

namespace Portal.Domain.GateEntries;

/// <summary>Placa brasileira: antiga (ABC1234) ou Mercosul (ABC1D23).</summary>
public static partial class LicensePlate
{
    public static string Normalize(string? raw) =>
        new((raw ?? "").ToUpperInvariant().Where(char.IsAsciiLetterOrDigit).ToArray());

    public static bool IsValid(string? plate) => PlateRegex().IsMatch(Normalize(plate));

    [GeneratedRegex("^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$")]
    private static partial Regex PlateRegex();
}
