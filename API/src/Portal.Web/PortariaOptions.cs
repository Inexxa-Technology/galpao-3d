namespace Portal.Web;

public sealed class PortariaOptions
{
    public const string Section = "Portaria";

    /// <summary>
    /// Por quantas horas após a aprovação o caminhão continua na lista com "pode sair"
    /// se a portaria não liberar a saída. 0 = sem limite: fica até clicarem em "Liberar saída".
    /// </summary>
    public int HorasAprovadosVisiveis { get; set; }

    /// <summary>Intervalo de atualização automática da lista da portaria.</summary>
    public int SegundosAtualizacao { get; set; } = 20;

    /// <summary>Fuso para exibir as datas (o LN grava em UTC).</summary>
    public string FusoHorario { get; set; } = "America/Sao_Paulo";
}
