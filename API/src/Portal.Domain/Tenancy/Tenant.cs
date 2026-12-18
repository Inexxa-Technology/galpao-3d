namespace Portal.Domain.Tenancy;

public class Tenant
{
    public int Id { get; set; }
    public string Name { get; set; } = "";
    public string Cnpj { get; set; } = "";
    public bool Active { get; set; } = true;
    public List<TenantEnvironment> Environments { get; set; } = [];
}
