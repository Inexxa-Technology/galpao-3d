namespace Portal.Domain.Users;

public enum UserRole
{
    /// <summary>Recepcionista: cria os registros de portaria.</summary>
    Portaria = 1,
    /// <summary>Do cliente: o que a Portaria faz + gerencia os usuários do próprio cliente.</summary>
    Administrador = 3,
    /// <summary>Da plataforma: cadastra clientes, ambientes e usuários de qualquer cliente.</summary>
    SuperAdmin = 4
}

public static class Roles
{
    public const string Portaria = nameof(UserRole.Portaria);
    public const string Administrador = nameof(UserRole.Administrador);
    public const string SuperAdmin = nameof(UserRole.SuperAdmin);

    public const string PodeRegistrar = Portaria + "," + Administrador;
    public const string PodeGerenciarUsuarios = Administrador + "," + SuperAdmin;
}
