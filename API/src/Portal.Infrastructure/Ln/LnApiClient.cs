using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Portal.Domain.Tenancy;
using Portal.Infrastructure.Ion;

namespace Portal.Infrastructure.Ln;

/// <summary>
/// Chamadas ao LN pelo ION API Gateway: {iu}/{ti}/{path}, Bearer + X-Infor-LnCompany.
/// Em 401 invalida o token e tenta mais uma vez.
/// </summary>
public sealed class LnApiClient(
    IHttpClientFactory httpFactory,
    IonTokenProvider tokens,
    ITenantContext tenant)
{
    public const string HttpClientName = "ln-api";

    // Nomes de propriedade enviados exatamente como no código (o LN diferencia maiúsculas).
    public static readonly JsonSerializerOptions Json = new() { PropertyNameCaseInsensitive = true };

    public Task<T> GetAsync<T>(string path, CancellationToken ct = default) =>
        SendAsync<T>(HttpMethod.Get, path, null, ct);

    public Task<T> PostAsync<T>(string path, object body, CancellationToken ct = default) =>
        SendAsync<T>(HttpMethod.Post, path, body, ct);

    private async Task<T> SendAsync<T>(HttpMethod method, string path, object? body, CancellationToken ct)
    {
        var env = tenant.Current;
        var url = BuildUrl(env, path);
        var http = httpFactory.CreateClient(HttpClientName);

        for (var attempt = 1; ; attempt++)
        {
            using var req = new HttpRequestMessage(method, url);
            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", await tokens.GetTokenAsync(env, ct));
            req.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
            req.Headers.Add("X-Infor-LnCompany", env.LnCompany);
            if (body is not null)
                req.Content = JsonContent.Create(body, options: Json);

            using var resp = await http.SendAsync(req, ct);

            if (resp.StatusCode == HttpStatusCode.Unauthorized && attempt == 1)
            {
                tokens.Invalidate(env.Id);
                continue;
            }

            if (!resp.IsSuccessStatusCode)
                throw new LnApiException(resp.StatusCode, url, await resp.Content.ReadAsStringAsync(ct));

            if (resp.StatusCode == HttpStatusCode.NoContent || resp.Content.Headers.ContentLength == 0)
                return default!;

            return (await resp.Content.ReadFromJsonAsync<T>(Json, ct))!;
        }
    }

    internal static string BuildUrl(TenantEnvironment env, string path) =>
        $"{env.ApiBaseUrl.TrimEnd('/')}/{env.IonTenantId}/{path.TrimStart('/')}";
}
