-- Laudo de vistoria de entrada.
-- Aditivo: não apaga vistorias, itens, fotos nem veículos.
-- Acrescenta a classificação AUSENTE e conclui um rascunho já salvo, em vez de criar outra vistoria.

ALTER TABLE public.vehicle_entry_inspection_items
  DROP CONSTRAINT IF EXISTS vehicle_entry_inspection_items_class_check;

ALTER TABLE public.vehicle_entry_inspection_items
  ADD CONSTRAINT vehicle_entry_inspection_items_class_check CHECK (
    classification IS NULL
    OR classification IN (
      'BOM',
      'REGULAR',
      'DANIFICADO',
      'SEM_TESTE',
      'INEXISTENTE',
      'SEM_ACESSO_TRANCADO',
      'AUSENTE'
    )
  );

CREATE OR REPLACE FUNCTION complete_vehicle_entry_inspection(
  p_user_id uuid,
  p_vehicle_id uuid,
  p_inspector_user_id uuid,
  p_inspector_name text,
  p_general_notes text,
  p_diagram_markers jsonb,
  p_items jsonb,
  p_damages jsonb,
  p_inspection_variant text DEFAULT 'LEVE',
  p_form_extras jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_vehicle vehicles%ROWTYPE;
  v_inspection_id uuid;
  v_number bigint;
  v_status text;
  v_item jsonb;
  v_damage jsonb;
  v_damage_id uuid;
  v_variant text;
BEGIN
  v_variant := COALESCE(NULLIF(upper(trim(p_inspection_variant)), ''), 'LEVE');

  SELECT * INTO v_vehicle
  FROM vehicles
  WHERE id = p_vehicle_id AND user_id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Veículo não encontrado.';
  END IF;

  IF v_vehicle.status::text = 'REMOVIDO' THEN
    RAISE EXCEPTION 'Veículo removido do pátio.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM vehicle_entry_inspections
    WHERE vehicle_id = p_vehicle_id
      AND inspection_type = 'ENTRADA'
      AND status = 'CONCLUIDA'
  ) THEN
    RAISE EXCEPTION 'Este veículo já possui vistoria de entrada concluída.';
  END IF;

  IF v_vehicle.status::text = 'AGUARDANDO_VISTORIA' THEN
    IF COALESCE(v_vehicle.entry_inspection_flow, false) IS NOT TRUE THEN
      RAISE EXCEPTION 'Veículo não pertence ao fluxo de vistoria eletrônica.';
    END IF;
  ELSIF v_vehicle.status::text NOT IN (
    'NO_PATIO', 'LIBERACAO_SOLICITADA', 'LIBERACAO_CONFIRMADA',
    'REMocao_CONFIRMADA', 'REMOCAO_CONFIRMADA'
  ) THEN
    RAISE EXCEPTION 'Veículo não está no pátio para vistoria.';
  END IF;

  SELECT id, inspection_number, status
  INTO v_inspection_id, v_number, v_status
  FROM vehicle_entry_inspections
  WHERE vehicle_id = p_vehicle_id
    AND inspection_type = 'ENTRADA'
    AND status = 'EM_ANDAMENTO'
  ORDER BY updated_at DESC
  LIMIT 1;

  IF v_inspection_id IS NOT NULL THEN
    UPDATE vehicle_entry_inspections
    SET inspection_variant = v_variant,
        status = 'CONCLUIDA',
        general_notes = NULLIF(trim(p_general_notes), ''),
        diagram_markers = COALESCE(p_diagram_markers, '[]'::jsonb),
        form_extras = COALESCE(p_form_extras, '{}'::jsonb),
        completed_at = now(),
        completed_by_user_id = p_inspector_user_id,
        completed_by_name = NULLIF(trim(p_inspector_name), ''),
        updated_at = now()
    WHERE id = v_inspection_id;
  ELSE
    v_number := nextval('vehicle_entry_inspection_number_seq');
    INSERT INTO vehicle_entry_inspections (
      user_id, vehicle_id, inspection_number, inspection_type, inspection_variant, status,
      general_notes, diagram_markers, form_extras,
      completed_at, completed_by_user_id, completed_by_name, updated_at
    ) VALUES (
      p_user_id, p_vehicle_id, v_number, 'ENTRADA', v_variant, 'CONCLUIDA',
      NULLIF(trim(p_general_notes), ''), COALESCE(p_diagram_markers, '[]'::jsonb), COALESCE(p_form_extras, '{}'::jsonb),
      now(), p_inspector_user_id, NULLIF(trim(p_inspector_name), ''), now()
    )
    RETURNING id INTO v_inspection_id;
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_items, '[]'::jsonb))
  LOOP
    INSERT INTO vehicle_entry_inspection_items (
      inspection_id, category, item_key, item_label, classification
    ) VALUES (
      v_inspection_id,
      v_item->>'category',
      v_item->>'item_key',
      v_item->>'item_label',
      NULLIF(v_item->>'classification', '')
    )
    ON CONFLICT (inspection_id, item_key) DO UPDATE SET
      category = EXCLUDED.category,
      item_label = EXCLUDED.item_label,
      classification = EXCLUDED.classification;
  END LOOP;

  FOR v_damage IN SELECT * FROM jsonb_array_elements(COALESCE(p_damages, '[]'::jsonb))
  LOOP
    INSERT INTO vehicle_entry_inspection_damages (
      inspection_id, item_key, area_label, damage_type, severity, description, notes
    ) VALUES (
      v_inspection_id,
      NULLIF(v_damage->>'item_key', ''),
      COALESCE(v_damage->>'area_label', 'Área'),
      COALESCE(v_damage->>'damage_type', 'Outro'),
      NULLIF(v_damage->>'severity', ''),
      NULLIF(v_damage->>'description', ''),
      NULLIF(v_damage->>'notes', '')
    )
    RETURNING id INTO v_damage_id;
  END LOOP;

  UPDATE vehicles
  SET status = 'NO_PATIO', updated_at = now()
  WHERE id = p_vehicle_id AND user_id = p_user_id AND status::text = 'AGUARDANDO_VISTORIA';

  RETURN jsonb_build_object(
    'inspection_id', v_inspection_id,
    'inspection_number', v_number,
    'vehicle_id', p_vehicle_id,
    'inspection_variant', v_variant
  );
END;
$$;

REVOKE ALL ON FUNCTION complete_vehicle_entry_inspection(uuid, uuid, uuid, text, text, jsonb, jsonb, jsonb, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION complete_vehicle_entry_inspection(uuid, uuid, uuid, text, text, jsonb, jsonb, jsonb, text, jsonb) TO service_role;

NOTIFY pgrst, 'reload schema';
