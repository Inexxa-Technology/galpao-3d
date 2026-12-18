namespace Portal.Domain.GateEntries;

/// <summary>
/// Campos embutidos na chave de acesso (layout NF-e 4.0), só para exibição.
/// Como a chave não é validada antes de gravar, <see cref="TryParse"/> é
/// defensivo: se não tiver 44 dígitos no formato esperado, retorna null em
/// vez de lançar exceção, e a tela simplesmente não mostra esses detalhes.
/// </summary>
public sealed record NfeKeyInfo(string Uf, string AnoMes, string CnpjEmitente, string Modelo, int Serie, long Numero)
{
    private const int Length = 44;

    public static NfeKeyInfo? TryParse(string? key)
    {
        key = NfeAccessKey.Normalize(key);
        if (key.Length != Length) return null;

        if (!int.TryParse(key.AsSpan(22, 3), out var serie)) return null;
        if (!long.TryParse(key.AsSpan(25, 9), out var numero)) return null;

        var uf = key[..2];
        var mes = key.Substring(4, 2);
        var ano = key.Substring(2, 2);
        var cnpj = key.Substring(6, 14);
        var modelo = key.Substring(20, 2);

        if (!cnpj.All(char.IsAsciiDigit)) return null;

        return new NfeKeyInfo(uf, $"{mes}/20{ano}", cnpj, modelo, serie, numero);
    }

    public string CnpjFormatado =>
        $"{CnpjEmitente[..2]}.{CnpjEmitente[2..5]}.{CnpjEmitente[5..8]}/{CnpjEmitente[8..12]}-{CnpjEmitente[12..]}";

    /// <summary>Chave em blocos de 4 para leitura humana.</summary>
    public static string Format(string key) =>
        string.Join(' ', Enumerable.Range(0, (key.Length + 3) / 4)
            .Select(i => key.Substring(i * 4, Math.Min(4, key.Length - i * 4))));
}
