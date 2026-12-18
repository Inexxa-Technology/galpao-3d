namespace Portal.Infrastructure.GateEntries;

/// <summary>Como o portal chama a API txnxx.PortariaNfe do LN pelo ION API Gateway.</summary>
public sealed class LnGateEntryOptions
{
    public const string Section = "LnGateEntries";

    /// <summary>Usa armazenamento em memória em vez do LN (só para desenvolvimento das telas).</summary>
    public bool UseFake { get; set; }

    /// <summary>
    /// Caminho relativo a {iu}/{ti}/ de cada função; "{function}" é trocado pelo nome
    /// (criarRegistro, aprovarRegistro, obterRegistro, listarRegistros).
    /// </summary>
    public string FunctionPath { get; set; } = "LN/lnapi/odata/txnxx.PortariaNfe/{function}";

    /// <summary>
    /// Funções expostas como GET: os parâmetros vão no path, no formato OData
    /// (ex.: obterRegistro(Id='1796745600')). As demais são POST com corpo JSON.
    /// </summary>
    public string[] GetFunctions { get; set; } = ["obterRegistro", "listarRegistros", "listarNotas"];

    /// <summary>
    /// Só para as funções POST: nome do parâmetro que embrulha o corpo (ex.: { "iData": {...} }).
    /// Vazio = o JSON vai "puro" no corpo.
    /// </summary>
    public string InputParameterName { get; set; } = "Data";
}
