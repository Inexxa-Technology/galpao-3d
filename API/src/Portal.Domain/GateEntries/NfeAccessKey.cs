namespace Portal.Domain.GateEntries;

/// <summary>
/// Chave de acesso da NF-e. Não há validação de formato (tamanho, dígito
/// verificador ou modelo) — só não pode se repetir entre registros, checagem
/// que é feita pelo LN (índice único em txnxa007.cnfe).
/// </summary>
public static class NfeAccessKey
{
    /// <summary>Tira espaços nas bordas (leitores de código de barras às vezes mandam algum).</summary>
    public static string Normalize(string? raw) => (raw ?? "").Trim();
}
