from rest_framework.exceptions import ValidationError


def query_int(request, name, default, minimum, maximum):
    try:
        value = int(request.query_params.get(name, default))
    except (TypeError, ValueError) as error:
        raise ValidationError({name: "Ingresá un número entero."}) from error
    if not minimum <= value <= maximum:
        raise ValidationError({name: f"El valor debe estar entre {minimum} y {maximum}."})
    return value
