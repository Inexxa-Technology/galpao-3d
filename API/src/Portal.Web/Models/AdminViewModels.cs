using System.ComponentModel.DataAnnotations;
using Portal.Domain.Tenancy;
using Portal.Domain.Users;

namespace Portal.Web.Models;

public class ClienteViewModel
{
    public int Id { get; set; }

    [Required(ErrorMessage = "Informe o nome."), StringLength(120)]
    [Display(Name = "Nome")]
    public string Name { get; set; } = "";

    [Required(ErrorMessage = "Informe o CNPJ."), Display(Name = "CNPJ")]
    public string Cnpj { get; set; } = "";

    [Display(Name = "Ativo")]
    public bool Active { get; set; } = true;
}

public class AmbienteViewModel
{
    public int Id { get; set; }
    public int TenantId { get; set; }
    public string TenantName { get; set; } = "";

    [Display(Name = "Tipo")]
    public EnvironmentKind Kind { get; set; } = EnvironmentKind.Development;

    [Required(ErrorMessage = "Informe a companhia LN."), StringLength(10)]
    [Display(Name = "Companhia LN")]
    public string LnCompany { get; set; } = "";

    [Display(Name = "Ativo")]
    public bool Active { get; set; } = true;

    [Display(Name = "Arquivo .ionapi")]
    public IFormFile? IonApi { get; set; }

    // Somente leitura (vindos do .ionapi já importado). Segredos nunca são exibidos.
    public bool Existente { get; set; }
    public string? IonTenantId { get; set; }
    public string? ClientId { get; set; }
    public string? ServiceAccessKey { get; set; }
    public string? ApiBaseUrl { get; set; }
}

public class UsuarioViewModel
{
    public int Id { get; set; }
    public int TenantId { get; set; }
    public string TenantName { get; set; } = "";

    [Required(ErrorMessage = "Informe o nome."), StringLength(120)]
    [Display(Name = "Nome")]
    public string Name { get; set; } = "";

    [Required(ErrorMessage = "Informe o e-mail."), EmailAddress(ErrorMessage = "E-mail inválido.")]
    [Display(Name = "E-mail")]
    public string Email { get; set; } = "";

    [Display(Name = "Perfil")]
    public UserRole Role { get; set; } = UserRole.Portaria;

    [DataType(DataType.Password), StringLength(100, MinimumLength = 8, ErrorMessage = "A senha deve ter ao menos 8 caracteres.")]
    [Display(Name = "Senha")]
    public string? Senha { get; set; }

    [Display(Name = "Ativo")]
    public bool Active { get; set; } = true;
}
