using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Portal.Domain.GateEntries;
using Portal.Domain.Security;
using Portal.Infrastructure.GateEntries;
using Portal.Infrastructure.Ion;
using Portal.Infrastructure.Ln;
using Portal.Infrastructure.Persistence;
using Portal.Infrastructure.Security;

namespace Portal.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddPortalInfrastructure(this IServiceCollection services, IConfiguration config)
    {
        services.AddDbContext<PortalDbContext>(o =>
            o.UseSqlServer(config.GetConnectionString("Portal")));

        // Chaves persistidas no banco do portal: sem isso cs/sask ficam irrecuperáveis
        // a cada restart/deploy. Em produção, proteja as chaves com certificado ou Key Vault
        // (.ProtectKeysWithCertificate / .ProtectKeysWithAzureKeyVault).
        services.AddDataProtection()
            .SetApplicationName("Portal.Portaria")
            .PersistKeysToDbContext<PortalDbContext>();

        services.AddMemoryCache();
        services.AddHttpClient(IonTokenProvider.HttpClientName, c => c.Timeout = TimeSpan.FromSeconds(30));
        services.AddHttpClient(LnApiClient.HttpClientName, c => c.Timeout = TimeSpan.FromSeconds(30));

        services.AddSingleton<ISecretProtector, DataProtectionSecretProtector>();
        services.AddSingleton<IonTokenProvider>();
        services.AddSingleton<IonConnectionTester>();
        services.AddScoped<LnApiClient>();

        var section = config.GetSection(LnGateEntryOptions.Section);
        services.Configure<LnGateEntryOptions>(section);
        if (section.GetValue<bool>(nameof(LnGateEntryOptions.UseFake)))
        {
            services.AddSingleton<InMemoryGateEntryStore>();
            services.AddScoped<IGateEntryService, InMemoryGateEntryService>();
        }
        else
        {
            services.AddScoped<IGateEntryService, LnGateEntryService>();
        }

        return services;
    }
}
