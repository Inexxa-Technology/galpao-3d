namespace Portal.Domain.Tenancy;

/// <summary>
/// Um ambiente (DEV/HML/PRD) de um cliente. Os campos espelham o arquivo .ionapi
/// (o nome do campo do .ionapi está entre parênteses).
/// </summary>
public class TenantEnvironment
{
    public int Id { get; set; }
    public int TenantId { get; set; }
    public Tenant? Tenant { get; set; }
    public EnvironmentKind Kind { get; set; }

    /// <summary>Tenant ION (ti).</summary>
    public string IonTenantId { get; set; } = "";
    /// <summary>Client ID OAuth2 (ci).</summary>
    public string ClientId { get; set; } = "";
    /// <summary>Client secret (cs), criptografado com Data Protection.</summary>
    public string ClientSecretEnc { get; set; } = "";
    /// <summary>Service account access key (saak).</summary>
    public string ServiceAccessKey { get; set; } = "";
    /// <summary>Service account secret key (sask), criptografado com Data Protection.</summary>
    public string ServiceSecretKeyEnc { get; set; } = "";
    /// <summary>Base do provedor de autorização (pu), ex.: https://mingle-sso.inforcloudsuite.com:443/TENANT/</summary>
    public string AuthBaseUrl { get; set; } = "";
    /// <summary>Caminho do endpoint de token (ot).</summary>
    public string TokenPath { get; set; } = "as/token.oauth2";
    /// <summary>Base do ION API Gateway (iu), ex.: https://mingle-ionapi.inforcloudsuite.com</summary>
    public string ApiBaseUrl { get; set; } = "";
    /// <summary>Companhia LN usada no header X-Infor-LnCompany.</summary>
    public string LnCompany { get; set; } = "";
    public bool Active { get; set; } = true;
}
