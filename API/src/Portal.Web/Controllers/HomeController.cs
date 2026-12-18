using Microsoft.AspNetCore.Mvc;
using Portal.Domain.Users;

namespace Portal.Web.Controllers;

public class HomeController : Controller
{
    public IActionResult Index()
    {
        if (User.IsInRole(Roles.SuperAdmin)) return RedirectToAction("Index", "Clientes");
        return RedirectToAction("Index", "Portaria");
    }

    [Microsoft.AspNetCore.Authorization.AllowAnonymous]
    public IActionResult Error() => View("ErroIntegracao");
}
