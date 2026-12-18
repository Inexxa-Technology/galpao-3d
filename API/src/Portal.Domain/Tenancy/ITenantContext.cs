namespace Portal.Domain.Tenancy;

/// <summary>Cliente/ambiente do usuário logado (vem das claims).</summary>
public interface ITenantContext
{
    TenantEnvironment Current { get; }
}
