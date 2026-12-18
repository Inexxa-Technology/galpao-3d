using System.Collections.Concurrent;
using System.Net.Http.Json;
using System.Text.Json.Serialization;
using Microsoft.Extensions.Logging;
using Portal.Domain.Security;
using Portal.Domain.Tenancy;

namespace Portal.Infrastructure.Ion;

/// <summary>
/// Obtém tokens OAuth2 do ION. Primeiro acesso: grant "password" com a service account do .ionapi.
/// Depois: renova com o refresh_token (que o ION rotaciona a cada uso); se a renovação falhar,
/// volta ao grant "password". Estado por ambiente, em memória; access token é renovado
/// 60s antes de expirar, então o polling nunca usa um token vencido.
/// </summary>
public sealed class IonTokenProvider(
    IHttpClientFactory httpFactory,
    ISecretProtector protector,
    ILogger<IonTokenProvider> log)
{
    public const string HttpClientName = "ion-auth";

    private sealed class State
    {
        public readonly SemaphoreSlim Gate = new(1, 1);
        public string? Access;
        public string? Refresh;
        public DateTime AccessExpiresUtc;
    }

    private readonly ConcurrentDictionary<int, State> _states = new();

    public async Task<string> GetTokenAsync(TenantEnvironment env, CancellationToken ct = default)
    {
        var s = _states.GetOrAdd(env.Id, _ => new State());
        if (Valid(s)) return s.Access!;

        await s.Gate.WaitAsync(ct);
        try
        {
            if (Valid(s)) return s.Access!;

            TokenResponse? resp = null;
            if (!string.IsNullOrEmpty(s.Refresh))
            {
                try { resp = await RequestAsync(env, RefreshForm(env, s.Refresh), ct); }
                catch (IonAuthException ex)
                {
                    log.LogInformation("Refresh token recusado no ambiente {Env}; usando grant password. {Msg}", env.Id, ex.Message);
                    s.Refresh = null;
                }
            }

            resp ??= await RequestAsync(env, PasswordForm(env), ct);

            s.Access = resp.AccessToken;
            // O ION rotaciona o refresh token: guarda sempre o mais novo.
            s.Refresh = string.IsNullOrEmpty(resp.RefreshToken) ? s.Refresh : resp.RefreshToken;
            s.AccessExpiresUtc = DateTime.UtcNow.AddSeconds(Math.Max(30, resp.ExpiresIn - 60));
            return s.Access;
        }
        finally
        {
            s.Gate.Release();
        }
    }

    /// <summary>Descarta o access token (ex.: 401); o próximo uso renova via refresh token.</summary>
    public void Invalidate(int environmentId)
    {
        if (_states.TryGetValue(environmentId, out var s)) s.Access = null;
    }

    /// <summary>Esquece access e refresh token (credenciais do ambiente mudaram).</summary>
    public void Reset(int environmentId) => _states.TryRemove(environmentId, out _);

    private static bool Valid(State s) => s.Access is not null && DateTime.UtcNow < s.AccessExpiresUtc;

    private Dictionary<string, string> PasswordForm(TenantEnvironment env) => new()
    {
        ["grant_type"] = "password",
        ["client_id"] = env.ClientId,
        ["client_secret"] = protector.Unprotect(env.ClientSecretEnc),
        ["username"] = env.ServiceAccessKey,
        ["password"] = protector.Unprotect(env.ServiceSecretKeyEnc),
    };

    private Dictionary<string, string> RefreshForm(TenantEnvironment env, string refresh) => new()
    {
        ["grant_type"] = "refresh_token",
        ["client_id"] = env.ClientId,
        ["client_secret"] = protector.Unprotect(env.ClientSecretEnc),
        ["refresh_token"] = refresh,
    };

    private async Task<TokenResponse> RequestAsync(TenantEnvironment env, Dictionary<string, string> form, CancellationToken ct)
    {
        var http = httpFactory.CreateClient(HttpClientName);
        using var resp = await http.PostAsync(TokenUrl(env), new FormUrlEncodedContent(form), ct);
        if (!resp.IsSuccessStatusCode)
        {
            var body = await resp.Content.ReadAsStringAsync(ct);
            throw new IonAuthException(
                $"Falha ao obter token ION ({(int)resp.StatusCode}, {form["grant_type"]}) para o ambiente {env.Id}: {body}");
        }

        return await resp.Content.ReadFromJsonAsync<TokenResponse>(ct)
               ?? throw new IonAuthException("Resposta de token ION vazia.");
    }

    /// <summary>pu normalmente termina com "/" e ot não começa com "/"; junta sem barra dupla.</summary>
    internal static string TokenUrl(TenantEnvironment env) =>
        $"{env.AuthBaseUrl.TrimEnd('/')}/{env.TokenPath.TrimStart('/')}";

    private sealed record TokenResponse(
        [property: JsonPropertyName("access_token")] string AccessToken,
        [property: JsonPropertyName("expires_in")] int ExpiresIn,
        [property: JsonPropertyName("refresh_token")] string? RefreshToken = null);
}

public sealed class IonAuthException(string message) : Exception(message);
