using System.Text.Json;
using System.Text.Json.Serialization;
using Portal.Domain.Security;
using Portal.Domain.Tenancy;

namespace Portal.Infrastructure.Ion;

/// <summary>Conteúdo de um arquivo .ionapi (credenciais de backend service do ION API Gateway).</summary>
public sealed class IonApiFile
{
    [JsonPropertyName("ti")] public string TenantId { get; set; } = "";
    [JsonPropertyName("cn")] public string? ClientName { get; set; }
    [JsonPropertyName("dt")] public string? DeploymentType { get; set; }
    [JsonPropertyName("ci")] public string ClientId { get; set; } = "";
    [JsonPropertyName("cs")] public string ClientSecret { get; set; } = "";
    [JsonPropertyName("iu")] public string IonApiUrl { get; set; } = "";
    [JsonPropertyName("pu")] public string ProviderUrl { get; set; } = "";
    [JsonPropertyName("oa")] public string? AuthorizationPath { get; set; }
    [JsonPropertyName("ot")] public string TokenPath { get; set; } = "as/token.oauth2";
    [JsonPropertyName("or")] public string? RevokePath { get; set; }
    [JsonPropertyName("ev")] public string? Version { get; set; }
    [JsonPropertyName("saak")] public string ServiceAccessKey { get; set; } = "";
    [JsonPropertyName("sask")] public string ServiceSecretKey { get; set; } = "";

    public static IonApiFile Parse(string json)
    {
        var file = JsonSerializer.Deserialize<IonApiFile>(json)
                   ?? throw new InvalidDataException("Arquivo .ionapi vazio.");
        if (string.IsNullOrWhiteSpace(file.ServiceAccessKey) || string.IsNullOrWhiteSpace(file.ServiceSecretKey))
            throw new InvalidDataException(
                "O .ionapi não tem saak/sask. Gere as credenciais como 'Backend Service' com service account.");
        return file;
    }

    /// <summary>Copia o .ionapi para o ambiente, criptografando cs e sask.</summary>
    public void ApplyTo(TenantEnvironment env, ISecretProtector protector)
    {
        env.IonTenantId = TenantId;
        env.ClientId = ClientId;
        env.ClientSecretEnc = protector.Protect(ClientSecret);
        env.ServiceAccessKey = ServiceAccessKey;
        env.ServiceSecretKeyEnc = protector.Protect(ServiceSecretKey);
        env.AuthBaseUrl = ProviderUrl;
        env.TokenPath = string.IsNullOrWhiteSpace(TokenPath) ? "as/token.oauth2" : TokenPath;
        env.ApiBaseUrl = IonApiUrl;
    }
}
