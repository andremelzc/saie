-- C-04 (auditoría): reclasifica los programas que estaban en «Otro». Solo toca los que siguen
-- en OTRO, así no pisa una categoría que alguien ya corrigió a mano.
UPDATE "software" SET "categoria" = 'DISENO_MODELADO', "fecha_actualizacion" = now()
  WHERE "categoria" = 'OTRO' AND lower("nombre") IN ('figma', 'staruml', 'bizagi modeler', 'draw.io', 'blender');
UPDATE "software" SET "categoria" = 'DATOS_ANALITICA', "fecha_actualizacion" = now()
  WHERE "categoria" = 'OTRO' AND lower("nombre") IN ('power bi desktop', 'knime', 'weka');
UPDATE "software" SET "categoria" = 'HERRAMIENTAS_DESARROLLO', "fecha_actualizacion" = now()
  WHERE "categoria" = 'OTRO' AND lower("nombre") IN ('git', 'docker desktop', 'postman', 'apache jmeter', 'selenium ide');
UPDATE "software" SET "categoria" = 'VIRTUALIZACION', "fecha_actualizacion" = now()
  WHERE "categoria" = 'OTRO' AND lower("nombre") IN ('virtualbox');
UPDATE "software" SET "categoria" = 'NAVEGADOR', "fecha_actualizacion" = now()
  WHERE "categoria" = 'OTRO' AND lower("nombre") IN ('google chrome');
UPDATE "software" SET "categoria" = 'GESTION_PROYECTOS', "fecha_actualizacion" = now()
  WHERE "categoria" = 'OTRO' AND lower("nombre") IN ('ganttproject');
UPDATE "software" SET "categoria" = 'AUTOMATIZACION', "fecha_actualizacion" = now()
  WHERE "categoria" = 'OTRO' AND lower("nombre") IN ('uipath studio community');
