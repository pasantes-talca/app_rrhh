#!/usr/bin/env python
import os
import sys


def main() -> None:
    if len(sys.argv) > 1 and sys.argv[1] == "test" and not any(argument.startswith("--settings") for argument in sys.argv):
        # El .env operativo puede apuntar a la base corporativa: nunca heredarlo
        # como destino de las pruebas por defecto.
        os.environ["DJANGO_SETTINGS_MODULE"] = "config.test_settings"
    else:
        os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
    from django.core.management import execute_from_command_line

    execute_from_command_line(sys.argv)


if __name__ == "__main__":
    main()
