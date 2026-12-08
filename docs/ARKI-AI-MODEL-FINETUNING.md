# ARKI — Afinamiento de modelos IA
## Documento funcional, capacidades, operación y gobierno

**Identificador:** ARKI-AI-FT-001
**Estado:** Diseño funcional de referencia; integración de ejecución pendiente
**Ubicación prevista:** Configuración ARKI → Inteligencia artificial → Afinamiento de modelos
**Principio rector:** CERO DEUDA — No Evidence = No Green

---

## 1. Propósito

La página **Afinamiento de modelos IA** administra el ciclo de adaptación especializada de modelos para ARKI. Su función no es simplemente ejecutar entrenamiento: debe controlar la procedencia de los datos, la compatibilidad del modelo base, la configuración, los recursos de cómputo, la ejecución, la evaluación y la publicación versionada.

La interfaz es un plano de control. No debe fingir que un proceso ocurrió cuando no existe un servicio de ejecución y evidencia persistida.

## 2. Alcance funcional

La página se organiza en seis áreas:

1. **Resumen:** ciclo de vida, estado de integración, bloqueos y gobernanza.
2. **Modelos base:** inventario de checkpoints, arquitectura, tokenizer, formato, licencia y compatibilidad.
3. **Datasets:** catálogo, versiones, hashes, licencias, limpieza, deduplicación y particiones.
4. **Afinamiento:** selección de método e hiperparámetros, validación previa y solicitud de trabajo.
5. **Evaluación:** comparación del modelo base y adaptado, regresiones, pruebas adversariales y aprobación.
6. **Versiones:** registro de adaptadores, artefactos derivados, manifiestos y estado de publicación.

## 3. Qué significa afinamiento

El afinamiento (fine-tuning) es una etapa de entrenamiento posterior a la preformación, que adapta un modelo existente a una distribución de tareas, estilo, dominio o comportamiento definido.

Métodos contemplados:

- **SFT (Supervised Fine-Tuning):** entrenamiento supervisado con ejemplos de instrucciones y respuestas.
- **LoRA:** entrena matrices adaptadoras de bajo rango, reduciendo los parámetros actualizados.
- **QLoRA:** combina cuantización del modelo base con entrenamiento de adaptadores. La compatibilidad depende de arquitectura, backend, precisión y memoria.
- **Full fine-tuning:** actualiza los pesos del modelo completo; requiere recursos considerablemente mayores.
- **DPO/RL post-training:** posible extensión futura, no se considera implementada en esta entrega.

La interfaz puede mostrar estas opciones, pero un método sólo debe habilitarse cuando el backend confirme compatibilidad real.

## 4. Distinción crítica: inferencia frente a entrenamiento

Los archivos **GGUF** presentes en el laboratorio son artefactos cuantizados utilizados en el flujo de inferencia con llama.cpp. Su presencia no demuestra que sean checkpoints aptos para entrenamiento.

Para entrenar normalmente se necesita un checkpoint compatible con el framework elegido, incluyendo pesos, configuración de arquitectura y tokenizer. El proceso puede producir adaptadores y, opcionalmente, un modelo combinado o convertido para inferencia.

Flujo conceptual:

1. Checkpoint base entrenable.
2. Dataset preparado.
3. Configuración de entrenamiento.
4. Preflight de dependencias y recursos.
5. Entrenamiento de adaptador o pesos.
6. Evaluación contra baseline.
7. Registro y aprobación.
8. Conversión/quantización para inferencia, cuando corresponda.

No se debe intentar entrenar directamente sobre un GGUF sólo porque el modelo se pueda ejecutar con llama.cpp.

## 5. Inventario observado en la inspección

La inspección aportada registró estos archivos en `ARE-AI-MODEL-LAB-C5.1-GIT/models`:

- `FluentlyQwen3-Coder-4B.Q4_K_M.gguf`
- `gemma-4-12B-coder-fable5-composer2.5-IQ4_XS.gguf`
- `gemma-4-12B-it-qat-UD-Q4_K_XL.gguf`
- `gemma-4-E2B-it-S-TS-Q4_K_S.gguf`
- `mtp-gemma-4-12B-it.gguf`
- `mtp-gemma-4-E2B-it.gguf`

La inspección también mostró dos servidores llama.cpp en `127.0.0.1:11800` y `127.0.0.1:11801`, SICL Web en `:8000` y SICL Core en `:8001`. Son observaciones de la fecha del registro, no una garantía de disponibilidad actual.

La asignación histórica identificada en el proyecto es RTX 3060 de 12 GB y RTX A400 de 4 GB. Son nodos independientes. **No se suman sus memorias ni se asume multi-GPU.**

La inspección de búsqueda de términos no demostró que exista un pipeline de fine-tuning implementado. La aparición de `peft` en resultados de búsqueda dentro de `site-packages` de Hugging Face no prueba que PEFT esté instalado, configurado o integrado como motor de entrenamiento del proyecto. Debe realizarse una inspección de dependencias y pruebas específica.

## 6. Modelo de datos recomendado

### 6.1 BaseModel
- `model_id`
- `display_name`
- `source_uri` o ruta local controlada
- `architecture`
- `tokenizer_ref`
- `weights_format`
- `license`
- `revision`
- `sha256_manifest`
- `training_compatibility`
- `compatibility_evidence`

### 6.2 Dataset
- `dataset_id`
- `version`
- `schema`
- `source_provenance`
- `license`
- `sha256`
- `record_count`
- `deduplication_report`
- `train_split`
- `validation_split`
- `test_split`
- `sensitive_data_review`
- `approval_state`

### 6.3 TrainingConfig
- `config_id`
- `base_model_id`
- `dataset_id`
- `method`
- `precision`
- `quantization`
- `lora_rank`
- `lora_alpha`
- `target_modules`
- `learning_rate`
- `epochs`
- `batch_size`
- `gradient_accumulation`
- `max_sequence_length`
- `seed`
- `gpu_assignment`
- `resource_estimate`

### 6.4 TrainingRun
- `run_id`
- `config_id`
- `status`
- `started_at`
- `finished_at`
- `runtime_version`
- `hardware_manifest`
- `logs_uri`
- `checkpoint_manifest`
- `failure_reason`
- `reproducibility_manifest`

### 6.5 Evaluation
- `evaluation_id`
- `base_model_revision`
- `candidate_revision`
- `dataset_version`
- `battery_id`
- `metrics`
- `regressions`
- `adversarial_results`
- `reviewer`
- `decision`

### 6.6 ModelRelease
- `release_id`
- `base_model_id`
- `adapter_id`
- `merged_artifact`
- `inference_format`
- `quantization`
- `sha256`
- `evaluation_id`
- `approval`
- `release_state`

## 7. Flujo de uso

### Paso 1 — Registrar el modelo base
Seleccionar un checkpoint entrenable. Validar arquitectura, tokenizer, licencia, revisión y hashes. Si sólo existe un GGUF de inferencia, marcarlo como `INFERENCE_ARTIFACT_ONLY` hasta localizar el checkpoint original.

### Paso 2 — Preparar el dataset
Importar o seleccionar el dataset desde un catálogo controlado. Validar formato, procedencia, licencia, duplicados, calidad, contaminación entre particiones y datos sensibles. No usar datos sin derechos o procedencia clara.

### Paso 3 — Elegir método
Elegir SFT con LoRA/QLoRA o ajuste completo según soporte del modelo y presupuesto de recursos. No ofrecer valores por defecto como si fueran universalmente óptimos.

### Paso 4 — Ejecutar preflight
El backend debe verificar:
- compatibilidad de arquitectura y framework;
- existencia de pesos y tokenizer;
- versiones CUDA, PyTorch y librerías;
- VRAM libre real y memoria RAM;
- longitud de secuencia y batch;
- almacenamiento para checkpoints y logs;
- GPU asignada y exclusividad del proceso;
- espacio de salida aislado;
- límites de presupuesto y tiempo.

Si falta evidencia, el preflight falla de forma cerrada.

### Paso 5 — Entrenar
La ejecución debe realizarse en un worker aislado, con identificador de trabajo, logs, checkpoints, métricas, control de cancelación y registro de errores. La UI no debe ejecutar comandos arbitrarios desde el navegador.

### Paso 6 — Evaluar
Comparar modelo base y candidato usando la misma batería, prompts, parámetros y criterios. Separar las métricas de entrenamiento de la evaluación oficial. Medir mejoras y regresiones, no sólo loss.

### Paso 7 — Registrar y publicar
Registrar adaptador y/o modelo combinado con manifiesto, hashes, configuración, dataset, runtime y evaluación. La publicación requiere aprobación humana explícita. Conversión y cuantización son etapas separadas del entrenamiento.

## 8. Gobierno y seguridad

- **No Evidence = No Green:** ningún estado exitoso sin evidencia verificable.
- No modificar la batería oficial original.
- Separar datasets de entrenamiento, validación y prueba.
- Evitar fuga de datos y contaminación entre particiones.
- No guardar secretos en el frontend.
- No permitir ejecución arbitraria de scripts desde la UI.
- Limitar concurrencia por GPU y reservar memoria con preflight.
- Mantener los nodos GPU independientes; no sumar VRAM.
- No sobrescribir modelos base ni artefactos previos.
- Conservar logs, hashes, configuración y checkpoints.
- No promover automáticamente un candidato.
- Registrar autor, fecha, aprobador y razón de cada decisión.

## 9. Arquitectura de integración prevista

La página React debe comunicarse con una API de control en SICL Core/SICL Web. La API valida autorización y contrato, crea una solicitud de experimento y la entrega a un worker de entrenamiento. El worker administra el framework y el proceso GPU. Los resultados se guardan en un registro persistente.

Componentes lógicos:

1. Frontend: configuración, visualización, aprobación.
2. API de control: validación, autorización, contratos y auditoría.
3. Job manager: cola, exclusión GPU, cancelación y estado.
4. Training worker: carga de checkpoint, dataset y framework.
5. Artifact store: checkpoints, adaptadores, logs y manifiestos.
6. Evaluation runner: baseline, batería, métricas y regresiones.
7. Registry: versiones y estado de publicación.

No se debe conectar directamente el navegador a los puertos de llama.cpp para ejecutar entrenamiento. Los endpoints de inferencia no son una API de entrenamiento.

## 10. Contratos API propuestos

Estos contratos son una propuesta; no se afirma que existan actualmente.

- `GET /api/ai-finetuning/capabilities`
- `GET /api/ai-finetuning/models`
- `GET /api/ai-finetuning/datasets`
- `POST /api/ai-finetuning/preflight`
- `POST /api/ai-finetuning/jobs`
- `GET /api/ai-finetuning/jobs/:jobId`
- `POST /api/ai-finetuning/jobs/:jobId/cancel`
- `GET /api/ai-finetuning/jobs/:jobId/logs`
- `POST /api/ai-finetuning/evaluations`
- `GET /api/ai-finetuning/releases`
- `POST /api/ai-finetuning/releases/:releaseId/approve`

Todos los endpoints de escritura deben exigir autorización, validación de esquema, idempotencia donde aplique y auditoría.

## 11. Estados de interfaz

Estados recomendados:
- `NOT_CONNECTED`
- `DISCOVERED`
- `UNVERIFIED`
- `PREFLIGHT_BLOCKED`
- `READY`
- `QUEUED`
- `RUNNING`
- `CANCEL_REQUESTED`
- `COMPLETED`
- `FAILED`
- `EVALUATION_PENDING`
- `APPROVED`
- `REJECTED`
- `RELEASED`

La interfaz inicial puede presentar inventario observado y estados no verificados. No debe presentar `READY`, `RUNNING`, `COMPLETED` o `RELEASED` sin una respuesta del servicio respaldada por evidencia.

## 12. Alcance de esta entrega

Esta entrega prepara:
- página React de afinamiento organizada dentro de Configuración ARKI;
- navegación interna por seis áreas;
- inventario de modelos basado en el registro observado;
- diseñador local de configuración;
- controles de gobernanza;
- estados explícitos de no verificación;
- pruebas de UI para navegación, inventario, validaciones y ausencia de ejecución;
- este documento funcional.

No incluye:
- entrenamiento real;
- instalación de dependencias;
- descarga de checkpoints;
- modificación de ARE;
- cambios a las baterías oficiales;
- endpoints backend;
- cola de jobs;
- publicación de modelos.

## 13. Criterios de aceptación

1. La ruta existente `/arki-ai-lab` continúa funcionando.
2. La página se presenta como Configuración → Inteligencia artificial → Afinamiento.
3. Las seis áreas se navegan sin recarga.
4. El inventario no afirma que GGUF sea entrenable.
5. No se puede preparar un borrador sin dataset y confirmación de gobernanza.
6. El botón sólo valida un borrador local; no crea jobs.
7. Evaluación y registro no muestran resultados inventados.
8. Las pruebas automatizadas pasan.
9. TypeScript y build pasan.
10. No se modifica ARE, la batería oficial ni archivos ajenos a esta página, su prueba y este documento.

## 14. Próximas fases

- **F1 — UI y documentación:** completar la página y pruebas.
- **F2 — Descubrimiento técnico:** verificar framework, dependencias, checkpoints y compatibilidad real de cada modelo.
- **F3 — API de control:** contratos, autorización, persistencia y auditoría.
- **F4 — Preflight y worker:** estimación de recursos, exclusión GPU y job aislado.
- **F5 — Piloto controlado:** un checkpoint compatible y dataset pequeño no oficial.
- **F6 — Evaluación y registro:** comparación reproducible, regresiones y aprobación.
- **F7 — Publicación:** artefactos derivados y formato de inferencia.

La fase siguiente no debe empezar por instalar paquetes a ciegas. Primero se debe verificar el entorno de entrenamiento y seleccionar un checkpoint compatible.
