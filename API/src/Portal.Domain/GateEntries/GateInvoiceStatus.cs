namespace Portal.Domain.GateEntries;

/// <summary>Situação de uma nota do registro (txnxa007.stat). Acompanha o Fiscal no LN.</summary>
public enum GateInvoiceStatus
{
    /// <summary>Nota ainda aberta no Fiscal (em verificação).</summary>
    EmVerificacao = 1,
    /// <summary>Liberada pelo Fiscal.</summary>
    Aprovada = 2,
    /// <summary>Recusada pelo Fiscal: o material deve ser devolvido ao fornecedor.</summary>
    Rejeitada = 3
}
