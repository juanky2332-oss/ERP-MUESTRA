-- 11 — Planes (Básico / Profesional / Pro) y nombre del asistente.
-- Los planes se guardan en empresas.modulos (ya existe): gastos_ia, firmados,
-- informes, fiscal, telegram, asistente, calculadora_mecanizado, presupuesto_plano.
-- Sin configurar = activo (las empresas existentes no pierden nada).
ALTER TABLE public.empresas ADD COLUMN IF NOT EXISTS asistente_nombre TEXT;
SELECT 'Migración 11 (planes y nombre del asistente) completada' AS status;

-- El plan contratado (empresas.modulos.plan_contratado) solo lo cambia el proveedor
-- (service_role). Un usuario de la empresa puede apagar/encender funciones, pero
-- nunca encender una que su plan no incluye, ni tocar el plan, aunque escriba
-- directamente contra la API con su sesión.
CREATE OR REPLACE FUNCTION public.proteger_plan_empresa() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  plan TEXT;
  excluidas TEXT[];
  k TEXT;
BEGIN
  IF coalesce(auth.role(), '') <> 'authenticated' THEN RETURN NEW; END IF;
  IF NEW.modulos IS NOT DISTINCT FROM OLD.modulos THEN RETURN NEW; END IF;
  IF (NEW.modulos->>'plan_contratado') IS DISTINCT FROM (OLD.modulos->>'plan_contratado') THEN
    RAISE EXCEPTION 'El plan contratado solo lo puede cambiar el proveedor';
  END IF;
  plan := OLD.modulos->>'plan_contratado';
  excluidas := CASE plan
    WHEN 'basico' THEN ARRAY['gastos_ia','firmados','informes','fiscal','telegram','asistente','calculadora_mecanizado','presupuesto_plano']
    WHEN 'profesional' THEN ARRAY['asistente','presupuesto_plano']
    ELSE ARRAY[]::TEXT[] END;
  FOREACH k IN ARRAY excluidas LOOP
    IF coalesce(NEW.modulos->>k, 'false') = 'true' THEN
      RAISE EXCEPTION 'La función % no está incluida en el plan %', k, plan;
    END IF;
  END LOOP;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_proteger_plan_empresa ON public.empresas;
CREATE TRIGGER trg_proteger_plan_empresa BEFORE UPDATE ON public.empresas
  FOR EACH ROW EXECUTE FUNCTION public.proteger_plan_empresa();
