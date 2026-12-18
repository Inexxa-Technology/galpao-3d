using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Portal.Domain.Tenancy;
using Portal.Domain.Users;
using Portal.Infrastructure.Persistence;
using Portal.Web.Controllers;

namespace Portal.Web;

/// <summary>
/// Cria o primeiro superadmin da plataforma quando ainda não existe nenhum, a partir de
/// Bootstrap:AdminEmail / Bootstrap:AdminPassword (variáveis de ambiente ou .env).
/// Ele fica num cliente interno ("Plataforma"), que não aparece na lista de clientes.
/// </summary>
public static class AdminBootstrap
{
    public static async Task RunAsync(IServiceProvider services)
    {
        using var scope = services.CreateScope();
        var sp = scope.ServiceProvider;
        var config = sp.GetRequiredService<IConfiguration>();
        var email = config["Bootstrap:AdminEmail"]?.Trim().ToLowerInvariant();
        var password = config["Bootstrap:AdminPassword"];
        if (string.IsNullOrWhiteSpace(email) || string.IsNullOrWhiteSpace(password)) return;

        var db = sp.GetRequiredService<PortalDbContext>();
        if (await db.Users.AnyAsync(u => u.Role == UserRole.SuperAdmin)) return;

        var tenant = await db.Tenants.FirstOrDefaultAsync(t => t.Cnpj == ClientesController.PlataformaCnpj)
                     ?? new Tenant { Name = "Plataforma", Cnpj = ClientesController.PlataformaCnpj };

        var hasher = sp.GetRequiredService<IPasswordHasher<PortalUser>>();
        var user = new PortalUser { Tenant = tenant, Email = email, Name = "Superadmin", Role = UserRole.SuperAdmin };
        user.PasswordHash = hasher.HashPassword(user, password);
        db.Users.Add(user);
        await db.SaveChangesAsync();
    }
}
