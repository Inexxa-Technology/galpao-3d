namespace Portal.Domain.GateEntries;

/// <summary>txnxa006 – Registro de Portaria.</summary>
public class GateEntry
{
    /// <summary>chdt (PK), UTC.</summary>
    public DateTime CheckInUtc { get; set; }
    public GateEntryStatus Status { get; set; }
    public string DriverName { get; set; } = "";
    public string LicensePlate { get; set; } = "";
    public string CheckedInBy { get; set; } = "";
    public DateTime? ApprovedUtc { get; set; }
    public string? ApprovedBy { get; set; }
    /// <summary>exdt: quando a portaria liberou a saída.</summary>
    public DateTime? ReleasedUtc { get; set; }
    /// <summary>exby: quem liberou a saída.</summary>
    public string? ReleasedBy { get; set; }
    public List<GateEntryInvoice> Invoices { get; set; } = [];

    /// <summary>Notas recusadas no recebimento: a portaria precisa saber que o material volta.</summary>
    public IEnumerable<GateEntryInvoice> InvoicesToReturn =>
        Invoices.Where(i => i.Status == GateInvoiceStatus.Rejeitada);
}

/// <summary>txnxa007 – Notas do Registro.</summary>
public class GateEntryInvoice
{
    public DateTime CheckInUtc { get; set; }
    public string AccessKey { get; set; } = "";
    /// <summary>Número da nota (btnfe100.docn); vazio se o LN não devolveu.</summary>
    public string Number { get; set; } = "";
    public GateInvoiceStatus Status { get; set; } = GateInvoiceStatus.EmVerificacao;
}
