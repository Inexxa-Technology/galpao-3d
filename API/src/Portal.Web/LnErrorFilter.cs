using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.AspNetCore.Mvc.ModelBinding;
using Microsoft.AspNetCore.Mvc.ViewFeatures;
using Portal.Domain.Integration;
using Portal.Infrastructure.Ion;
using Portal.Infrastructure.Ln;
using Portal.Infrastructure.Persistence;
using Portal.Web.Tenancy;

namespace Portal.Web;

/// <summary>
/// Falhas de comunicação com ION/LN (ou do mock local) viram uma página amigável com um
/// código de referência; o detalhe técnico é gravado em IntegrationErrors (tela "Erros de
/// integração") e no log.
/// </summary>
public sealed class LnErrorFilter(
    ILogger<LnErrorFilter> logger,
    IModelMetadataProvider metadata,
    PortalDbContext db) : IAsyncExceptionFilter
{
    public async Task OnExceptionAsync(ExceptionContext context)
    {
        var ex = context.Exception;
        var (message, source) = ex switch
        {
            IonAuthException => ("Não foi possível autenticar no Infor ION. Verifique as credenciais do ambiente.", "ION"),
            // Recusa de regra de negócio do LN (dal.set.error.message): mostra o texto que o LN devolveu.
            LnApiException { StatusCode: System.Net.HttpStatusCode.UnprocessableEntity } ln
                => (LnMessage(ln.Body) ?? "O Infor LN recusou a operação.", "LN"),
            LnApiException => ("O Infor LN recusou ou não respondeu à operação.", "LN"),
            HttpRequestException or TaskCanceledException => ("Sem comunicação com o Infor LN. Tente novamente.", "Rede"),
            // Lançada pelo mock em memória (LnGateEntries:UseFake) para simular uma recusa do LN,
            // por exemplo NF-e duplicada ou colisão de chdt no mesmo segundo.
            InvalidOperationException => (ex.Message, "LN"),
            _ => (null, ""),
        };
        if (message is null) return;

        // Recusa de regra de negócio do LN (ex.: nota inexistente, registro já liberado) não é falha
        // de integração: mostra a mensagem, mas não grava em "Erros de integração" nem gera código.
        var negocio = ex is InvalidOperationException or LnApiException { StatusCode: System.Net.HttpStatusCode.UnprocessableEntity };
        long? id = null;
        if (negocio)
        {
            logger.LogInformation("Recusa do LN: {Mensagem}", message);
        }
        else
        {
            id = await RecordAsync(context.HttpContext, ex, source);
            logger.LogError(ex, "Erro na integração com o LN (ref. {Ref})", id);
        }

        context.Result = new ViewResult
        {
            ViewName = "ErroIntegracao",
            ViewData = new ViewDataDictionary(metadata, context.ModelState)
            {
                ["Mensagem"] = message,
                ["Referencia"] = id,
            },
        };
        context.ExceptionHandled = true;
    }

    private async Task<long?> RecordAsync(HttpContext http, Exception ex, string source)
    {
        try
        {
            var user = http.User;
            var ln = ex as LnApiException;
            var error = new IntegrationError
            {
                OccurredUtc = DateTime.UtcNow,
                TenantId = int.TryParse(user.FindFirstValue(PortalClaims.TenantId), out var t) ? t : null,
                TenantName = user.FindFirstValue(PortalClaims.TenantName) ?? "",
                Environment = user.FindFirstValue(PortalClaims.EnvironmentKind) ?? "",
                UserEmail = user.FindFirstValue(ClaimTypes.Email) ?? "",
                Source = source,
                Operation = ln is null ? ex.GetType().Name : FunctionName(ln.Url),
                HttpStatus = ln is null ? null : (int)ln.StatusCode,
                Message = Cut(ln is null ? ex.Message : LnMessage(ln.Body) ?? ex.Message, 500),
                Detail = Cut(ln is null ? ex.ToString() : $"{ln.Url}\n\n{ln.Body}", 4000),
                RequestPath = Cut($"{http.Request.Method} {http.Request.Path}", 300),
            };
            db.IntegrationErrors.Add(error);
            await db.SaveChangesAsync();
            return error.Id;
        }
        catch (Exception saveEx)
        {
            // Nunca deixa a gravação do erro atrapalhar a resposta ao usuário.
            logger.LogError(saveEx, "Não foi possível gravar o erro de integração");
            return null;
        }
    }

    /// <summary>.../txnxx.PortariaNfe/listarRegistros(Data=@Data)?... → listarRegistros</summary>
    private static string FunctionName(string url)
    {
        var path = url.Split('?')[0];
        var last = path[(path.LastIndexOf('/') + 1)..];
        var paren = last.IndexOf('(');
        return Cut(paren >= 0 ? last[..paren] : last, 100);
    }

    /// <summary>Extrai error.message do corpo OData do LN, se for JSON.</summary>
    internal static string? LnMessage(string body)
    {
        try
        {
            using var doc = JsonDocument.Parse(body);
            return doc.RootElement.TryGetProperty("error", out var e) && e.TryGetProperty("message", out var m)
                ? m.GetString() : null;
        }
        catch (JsonException) { return null; }
    }

    private static string Cut(string s, int max) => s.Length <= max ? s : s[..(max - 1)] + "…";
}
