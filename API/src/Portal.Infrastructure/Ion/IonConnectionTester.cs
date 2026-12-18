using System.Net.Http.Headers;
using System.Text.Json;
using Portal.Domain.Tenancy;
using Portal.Infrastructure.Ln;

namespace Portal.Infrastructure.Ion;

public sealed record ConnectionTestResult(bool TokenOk, bool LnOk, string Message);

/// <summary>
/// "Testar conexão": obtém um token novo e chama listarRegistros da API publicada no LN
/// do ambiente. Não depende da sessão do usuário (serve para qualquer ambiente).
/// </summary>
public sealed class IonConnectionTester(IonTokenProvider tokens, IHttpClientFactory httpFactory)
{
    public async Task<ConnectionTestResult> TestAsync(TenantEnvironment env, string functionPath, CancellationToken ct = default)
    {
        string token;
        try
        {
            tokens.Reset(env.Id);
            token = await tokens.GetTokenAsync(env, ct);
        }
        catch (Exception ex) when (ex is IonAuthException or HttpRequestException or TaskCanceledException)
        {
            return new(false, false, "Falha ao obter o token do ION: " + ex.Message);
        }

        var data = Uri.EscapeDataString(JsonSerializer.Serialize(new Dictionary<string, string>
        {
            ["SomentePendentes"] = "1",
            ["AprovadosDesde"] = "0",
        }));
        var path = functionPath.Replace("{function}", "listarRegistros") + $"(Data=@Data)?%40Data={data}";

        try
        {
            using var req = new HttpRequestMessage(HttpMethod.Get, LnApiClient.BuildUrl(env, path));
            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
            req.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
            req.Headers.Add("X-Infor-LnCompany", env.LnCompany);
            using var resp = await httpFactory.CreateClient(LnApiClient.HttpClientName).SendAsync(req, ct);
            if (resp.IsSuccessStatusCode)
                return new(true, true, "Token obtido e API do LN respondeu (HTTP " + (int)resp.StatusCode + ").");

            var body = await resp.Content.ReadAsStringAsync(ct);
            return new(true, false, $"Token ok, mas o LN respondeu HTTP {(int)resp.StatusCode}: {Trim(body)}");
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException)
        {
            return new(true, false, "Token ok, mas a chamada ao LN falhou: " + ex.Message);
        }
    }

    private static string Trim(string s) => s.Length <= 300 ? s : s[..300] + "…";
}
