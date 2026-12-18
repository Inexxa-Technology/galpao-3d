namespace Portal.Domain.GateEntries;

/// <summary>Enum stat da tabela txnxa006.</summary>
public enum GateEntryStatus
{
    NaPortaria = 1,
    Aprovado = 2,
    /// <summary>Saída liberada pela portaria.</summary>
    Saiu = 4
}
