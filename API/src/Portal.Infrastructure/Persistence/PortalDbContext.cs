using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Portal.Domain.Integration;
using Portal.Domain.Tenancy;
using Portal.Domain.Users;

namespace Portal.Infrastructure.Persistence;

/// <summary>
/// Banco próprio do portal: só tenants, ambientes, usuários e as chaves do Data Protection.
/// Tabelas de negócio ficam no Infor LN.
/// </summary>
public class PortalDbContext(DbContextOptions<PortalDbContext> options)
    : DbContext(options), IDataProtectionKeyContext
{
    public DbSet<Tenant> Tenants => Set<Tenant>();
    public DbSet<TenantEnvironment> Environments => Set<TenantEnvironment>();
    public DbSet<PortalUser> Users => Set<PortalUser>();
    public DbSet<IntegrationError> IntegrationErrors => Set<IntegrationError>();
    public DbSet<DataProtectionKey> DataProtectionKeys { get; set; } = null!;

    protected override void OnModelCreating(ModelBuilder b)
    {
        b.Entity<Tenant>(e =>
        {
            e.ToTable("Tenants");
            e.Property(x => x.Name).HasMaxLength(120).IsRequired();
            e.Property(x => x.Cnpj).HasMaxLength(14).IsRequired();
            e.HasIndex(x => x.Cnpj).IsUnique();
            e.HasMany(x => x.Environments).WithOne(x => x.Tenant).HasForeignKey(x => x.TenantId);
        });

        b.Entity<TenantEnvironment>(e =>
        {
            e.ToTable("TenantEnvironments");
            e.HasIndex(x => new { x.TenantId, x.Kind }).IsUnique();
            e.Property(x => x.IonTenantId).HasMaxLength(100).IsRequired();
            e.Property(x => x.ClientId).HasMaxLength(300).IsRequired();
            e.Property(x => x.ClientSecretEnc).HasMaxLength(2000).IsRequired();
            e.Property(x => x.ServiceAccessKey).HasMaxLength(500).IsRequired();
            e.Property(x => x.ServiceSecretKeyEnc).HasMaxLength(2000).IsRequired();
            e.Property(x => x.AuthBaseUrl).HasMaxLength(300).IsRequired();
            e.Property(x => x.TokenPath).HasMaxLength(100).IsRequired();
            e.Property(x => x.ApiBaseUrl).HasMaxLength(300).IsRequired();
            e.Property(x => x.LnCompany).HasMaxLength(10).IsRequired();
        });

        b.Entity<IntegrationError>(e =>
        {
            e.ToTable("IntegrationErrors");
            e.HasIndex(x => x.OccurredUtc);
            e.HasIndex(x => new { x.TenantId, x.OccurredUtc });
            e.Property(x => x.TenantName).HasMaxLength(120);
            e.Property(x => x.Environment).HasMaxLength(20);
            e.Property(x => x.UserEmail).HasMaxLength(200);
            e.Property(x => x.Source).HasMaxLength(10);
            e.Property(x => x.Operation).HasMaxLength(100);
            e.Property(x => x.Message).HasMaxLength(500);
            e.Property(x => x.Detail).HasMaxLength(4000);
            e.Property(x => x.RequestPath).HasMaxLength(300);
        });

        b.Entity<PortalUser>(e =>
        {
            e.ToTable("Users");
            e.Property(x => x.Email).HasMaxLength(200).IsRequired();
            e.HasIndex(x => x.Email).IsUnique();
            e.Property(x => x.Name).HasMaxLength(120).IsRequired();
            e.Property(x => x.PasswordHash).HasMaxLength(500).IsRequired();
            e.HasOne(x => x.Tenant).WithMany().HasForeignKey(x => x.TenantId);
        });
    }
}
