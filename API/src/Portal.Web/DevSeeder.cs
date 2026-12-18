using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Portal.Domain.Security;
using Portal.Domain.Tenancy;
using Portal.Domain.Users;
using Portal.Infrastructure.Ion;
using Portal.Infrastructure.Persistence;

namespace Portal.Web;

/// <summary>
/// Só em Development: aplica migrations e, se o banco estiver vazio, cria um cliente "Demo"
/// com ambiente DEV (a partir de Seed:IonApiFile, se informado) e três usuários.
/// </summary>
public static class DevSeeder
{
    public static async Task RunAsync(IServiceProvider services)
    {
        using var scope = services.CreateScope();
        var sp = scope.ServiceProvider;
        var db = sp.GetRequiredService<PortalDbContext>();
        var config = sp.GetRequiredService<IConfiguration>();
        var protector = sp.GetRequiredService<ISecretProtector>();
        var hasher = sp.GetRequiredService<IPasswordHasher<PortalUser>>();

        await db.Database.MigrateAsync();
        if (await db.Tenants.AnyAsync()) return;

        var env = new TenantEnvironment { Kind = EnvironmentKind.Development, LnCompany = config["Seed:LnCompany"] ?? "100" };
        var ionApiPath = config["Seed:IonApiFile"];
        if (!string.IsNullOrWhiteSpace(ionApiPath) && File.Exists(ionApiPath))
        {
            IonApiFile.Parse(await File.ReadAllTextAsync(ionApiPath)).ApplyTo(env, protector);
        }
        else
        {
            env.IonTenantId = "DEMO_TST";
            env.ClientId = "demo";
            env.ClientSecretEnc = protector.Protect("demo");
            env.ServiceAccessKey = "demo";
            env.ServiceSecretKeyEnc = protector.Protect("demo");
            env.AuthBaseUrl = "https://localhost/";
            env.ApiBaseUrl = "https://localhost";
        }

        var tenant = new Tenant { Name = "Cliente Demo", Cnpj = "00000000000191", Environments = [env] };
        db.Tenants.Add(tenant);

        var password = config["Seed:Password"] ?? "Portal@123";
        foreach (var (email, name, role) in new[]
                 {
                     ("portaria@demo.local", "Recepção", UserRole.Portaria),
                     ("admin@demo.local", "Administrador", UserRole.Administrador),
                 })
        {
            var user = new PortalUser { Tenant = tenant, Email = email, Name = name, Role = role };
            user.PasswordHash = hasher.HashPassword(user, password);
            db.Users.Add(user);
        }

        await db.SaveChangesAsync();
    }
}
