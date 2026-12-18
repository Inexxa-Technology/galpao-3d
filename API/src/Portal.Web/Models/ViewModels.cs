using System.ComponentModel.DataAnnotations;
using Portal.Domain.GateEntries;
using Portal.Domain.Tenancy;

namespace Portal.Web.Models;

public class LoginViewModel
{
    [Required(ErrorMessage = "Informe o e-mail."), EmailAddress(ErrorMessage = "E-mail inválido.")]
    [Display(Name = "E-mail")]
    public string Email { get; set; } = "";

    [Required(ErrorMessage = "Informe a senha."), DataType(DataType.Password)]
    [Display(Name = "Senha")]
    public string Senha { get; set; } = "";

    [Display(Name = "Ambiente")]
    public EnvironmentKind Ambiente { get; set; } = EnvironmentKind.Production;

    public string? ReturnUrl { get; set; }

    /// <summary>Preenchidos quando o acesso vem do link do ambiente (/Entrar/{tenant ION}).</summary>
    public string? IonTenant { get; set; }
    public string? ClienteNome { get; set; }
}

public class NovoRegistroViewModel
{
    [Required(ErrorMessage = "Informe o nome do motorista.")]
    [StringLength(60, ErrorMessage = "Máximo de 60 caracteres.")]
    [Display(Name = "Nome do Motorista")]
    public string Motorista { get; set; } = "";

    [Required(ErrorMessage = "Informe a placa.")]
    [StringLength(10)]
    [Display(Name = "Placa")]
    public string Placa { get; set; } = "";

    public List<NotaLidaViewModel> Notas { get; set; } = [];
}

public class NotaLidaViewModel
{
    public string Chave { get; set; } = "";
}

public class NotasSistemaViewModel
{
    public PageOf<SystemInvoice> Pagina { get; set; } = new([], 1, false);
}

public class PortariaListaViewModel
{
    public IReadOnlyList<GateEntry> Registros { get; set; } = [];
    public int HorasAprovadosVisiveis { get; set; }
    public DateTime AtualizadoEmUtc { get; set; }
}
