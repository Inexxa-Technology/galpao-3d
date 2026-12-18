namespace Portal.Domain.Integration;

/// <summary>Falha numa chamada ao ION/LN, gravada para consulta pelos desenvolvedores.</summary>
public class IntegrationError
{
    public long Id { get; set; }
    public DateTime OccurredUtc { get; set; }

    public int? TenantId { get; set; }
    public string TenantName { get; set; } = "";
    /// <summary>Development / Homologation / Production.</summary>
    public string Environment { get; set; } = "";
    public string UserEmail { get; set; } = "";

    /// <summary>Origem: LN (API respondeu erro), ION (token) ou Rede (sem resposta).</summary>
    public string Source { get; set; } = "";
    /// <summary>Função chamada, ex.: criarRegistro.</summary>
    public string Operation { get; set; } = "";
    public int? HttpStatus { get; set; }
    public string Message { get; set; } = "";
    /// <summary>Corpo da resposta / detalhes técnicos.</summary>
    public string Detail { get; set; } = "";
    public string RequestPath { get; set; } = "";
}
