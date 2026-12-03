"""Saludo con nombre de pila estructurado, sin adivinar nombres desde apellidos."""
from empleados.models import Empleado
from administracion.models import Configuracion


def greeting_name(user):
    preferred = Configuracion.objects.filter(clave=f"saludo_nombre_usuario_{user.pk}").values_list("valor", flat=True).first()
    if preferred and preferred.strip():
        return preferred.split()[0]
    if user.empleado2_id:
        given_names = Empleado.objects.filter(pk=user.empleado2_id).values_list("nombre", flat=True).first()
        if given_names and given_names.strip():
            return given_names.split()[0].title()
    # nombre_mostrar y nombre_apellido no tienen un orden garantizado.
    # Un valor de una sola palabra no es ambiguo; en otro caso usar la cuenta.
    display = (user.nombre_mostrar or "").strip()
    return (display if len(display.split()) == 1 else user.usuario or "Usuario").title()
