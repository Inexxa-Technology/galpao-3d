using Portal.Domain.Tenancy;

namespace Portal.Web.Tenancy;

/// <summary>Preenchido pelo <see cref="TenantResolutionMiddleware"/> a partir das claims.</summary>
public sealed class TenantContext : ITenantContext
{
    private TenantEnvironment? _current;

    public TenantEnvironment Current =>
        _current ?? throw new InvalidOperationException("Nenhum cliente/ambiente resolvido para esta requisição.");

    public bool IsResolved => _current is not null;

    internal void Set(TenantEnvironment env) => _current = env;
}
