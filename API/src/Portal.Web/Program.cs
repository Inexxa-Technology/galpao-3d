using System.Globalization;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Localization;
using Microsoft.AspNetCore.Mvc.Authorization;
using Microsoft.Data.SqlClient;
using Portal.Domain.Tenancy;
using Portal.Domain.Users;
using Portal.Infrastructure;
using Portal.Web;
using Portal.Web.Tenancy;

// Antes de montar a configuração, para que DB_* (se vierem de um .env local)
// já apareçam como variáveis de ambiente comuns.
DotEnv.Load();

var builder = WebApplication.CreateBuilder(args);

// Se DB_SERVER estiver definido (.env ou variável de ambiente real), ele manda:
// monta a connection string do banco do portal a partir de DB_SERVER/DB_NAME/DB_USER/
// DB_PASSWORD/DB_ENCRIPT/DB_TRUST_SERVER_CERTIFICATE, sobrepondo ConnectionStrings:Portal
// do appsettings. Sem DB_SERVER, mantém o valor do appsettings (ex.: LocalDB em dev).
var dbServer = builder.Configuration["DB_SERVER"];
if (!string.IsNullOrWhiteSpace(dbServer))
{
    var csb = new SqlConnectionStringBuilder
    {
        DataSource = dbServer,
        InitialCatalog = builder.Configuration["DB_NAME"],
        UserID = builder.Configuration["DB_USER"],
        Password = builder.Configuration["DB_PASSWORD"],
        Encrypt = bool.TryParse(builder.Configuration["DB_ENCRIPT"], out var encrypt) && encrypt,
        TrustServerCertificate =
            bool.TryParse(builder.Configuration["DB_TRUST_SERVER_CERTIFICATE"], out var trust) && trust,
    };
    builder.Configuration["ConnectionStrings:Portal"] = csb.ConnectionString;
}

builder.Services.AddPortalInfrastructure(builder.Configuration);

builder.Services.Configure<PortariaOptions>(builder.Configuration.GetSection(PortariaOptions.Section));
builder.Services.AddSingleton<LocalTime>();

builder.Services.AddScoped<TenantContext>();
builder.Services.AddScoped<ITenantContext>(sp => sp.GetRequiredService<TenantContext>());
builder.Services.AddSingleton<IPasswordHasher<PortalUser>, PasswordHasher<PortalUser>>();

builder.Services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme)
    .AddCookie(o =>
    {
        o.LoginPath = "/Entrar";
        o.AccessDeniedPath = "/Account/AcessoNegado";
        o.ExpireTimeSpan = TimeSpan.FromHours(12);
        o.SlidingExpiration = true;
        o.Cookie.Name = "portal.auth";
        // Sessão expirada: cliente volta ao link do tenant dele; sem cookie do tenant (superadmin), login da plataforma.
        o.Events.OnRedirectToLogin = ctx =>
        {
            var tenant = ctx.Request.Cookies[Portal.Web.Controllers.AccountController.TenantCookie];
            var destino = ctx.RedirectUri;
            if (!string.IsNullOrEmpty(tenant) && System.Text.RegularExpressions.Regex.IsMatch(tenant, "^[A-Za-z0-9_.-]+$"))
            {
                var voltar = Uri.EscapeDataString(ctx.Request.PathBase + ctx.Request.Path + ctx.Request.QueryString);
                destino = $"{ctx.Request.PathBase}/Entrar/{tenant}?returnUrl={voltar}";
            }
            ctx.Response.Redirect(destino);
            return Task.CompletedTask;
        };
    });

builder.Services.AddControllersWithViews(o =>
{
    // Tudo exige login, exceto o que tiver [AllowAnonymous].
    o.Filters.Add(new AuthorizeFilter(new AuthorizationPolicyBuilder().RequireAuthenticatedUser().Build()));
    o.Filters.Add<LnErrorFilter>();
});

var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    await DevSeeder.RunAsync(app.Services);
}
else
{
    app.UseExceptionHandler("/Home/Error");
    app.UseHsts();
}

await AdminBootstrap.RunAsync(app.Services);

// Portal só em português: datas, números e mensagens em pt-BR.
var ptBr = new CultureInfo("pt-BR");
app.UseRequestLocalization(new RequestLocalizationOptions
{
    DefaultRequestCulture = new RequestCulture(ptBr),
    SupportedCultures = [ptBr],
    SupportedUICultures = [ptBr],
    RequestCultureProviders = [],
});

app.UseHttpsRedirection();
app.UseRouting();
app.UseAuthentication();
app.UseMiddleware<TenantResolutionMiddleware>();
app.UseAuthorization();

app.MapStaticAssets();
app.MapControllerRoute(name: "default", pattern: "{controller=Home}/{action=Index}/{id?}")
   .WithStaticAssets();

app.Run();
