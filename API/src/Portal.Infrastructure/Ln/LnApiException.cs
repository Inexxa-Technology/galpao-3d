using System.Net;

namespace Portal.Infrastructure.Ln;

public sealed class LnApiException(HttpStatusCode statusCode, string url, string body)
    : Exception($"LN respondeu {(int)statusCode} em {url}: {body}")
{
    public HttpStatusCode StatusCode { get; } = statusCode;
    public string Url { get; } = url;
    public string Body { get; } = body;
}
