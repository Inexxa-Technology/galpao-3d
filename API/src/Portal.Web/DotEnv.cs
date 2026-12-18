namespace Portal.Web;

/// <summary>
/// Carrega um arquivo .env (se existir) para variáveis de ambiente do processo,
/// antes do ASP.NET Core montar a configuração. Não sobrescreve uma variável que já
/// exista no ambiente (uma de verdade, definida pelo servidor/orquestrador, sempre ganha).
///
/// Procura o arquivo subindo a partir do diretório atual, porque "dotnet run" às vezes
/// roda com o diretório de trabalho na pasta do projeto (src/Portal.Web) e o .env fica
/// na raiz do repositório.
/// </summary>
internal static class DotEnv
{
    public static void Load()
    {
        var dir = new DirectoryInfo(Directory.GetCurrentDirectory());
        for (var i = 0; dir is not null && i < 6; i++, dir = dir.Parent)
        {
            var path = Path.Combine(dir.FullName, ".env");
            if (!File.Exists(path)) continue;

            foreach (var raw in File.ReadAllLines(path))
            {
                var line = raw.Trim();
                if (line.Length == 0 || line.StartsWith('#')) continue;

                var sep = line.IndexOf('=');
                if (sep <= 0) continue;

                var key = line[..sep].Trim();
                var value = line[(sep + 1)..].Trim().Trim('"');

                if (Environment.GetEnvironmentVariable(key) is null)
                    Environment.SetEnvironmentVariable(key, value);
            }
            return;
        }
    }
}
