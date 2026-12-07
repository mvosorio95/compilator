#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Pipeline ETL de Producción: Licencias de Construcción MIVED (República Dominicana)
=================================================================================
Extrae automáticamente los archivos más recientes de licencias emitidas desde el
Portal de Datos Abiertos de RD (CKAN API + Web Scraping fallback), normaliza
esquemas heterogéneos y codificaciones, filtra proyectos B2B de alto valor y
genera un libro Excel profesional con ranking de constructoras activas.
"""

from __future__ import annotations

import csv
import logging
import os
import re
import sys
import time
import unicodedata
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Iterable
from urllib.parse import unquote, urljoin, urlparse

import pandas as pd
import requests
from bs4 import BeautifulSoup
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.worksheet import Worksheet

# ==============================================================================
# CONFIGURACIÓN DE USUARIO
# Ajuste estos parámetros según sus criterios comerciales B2B sin modificar
# la lógica interna del pipeline.
# ==============================================================================

# Filtros de negocio
MIN_METROS: float = 500.0        # Superficie mínima aprobada en m² para calificar como proyecto B2B
AÑO_MINIMO: int = 2025           # Año mínimo de emisión de la licencia

# Fuente de datos (Portal de Datos Abiertos RD - MIVED)
DATASET_URL: str = "https://datos.gob.do/dataset/licencias-emitidas"
CKAN_API_URL: str = "https://datos.gob.do/api/3/action/package_show?id=licencias-emitidas"

# Descarga, red y rutas locales
CARPETA_RAW: str = "data_raw"
ARCHIVO_SALIDA: str = "Constructoras_MIVED_Activas.xlsx"
ARCHIVO_LOG: str = "proceso.log"
MAX_REINTENTOS: int = 3          # Reintentos máximos ante timeout o error transitorio
TIMEOUT_SEGUNDOS: int = 30       # Tiempo máximo de espera por petición HTTP
SOLO_MAS_RECIENTES: int | None = None  # Ej.: 3 para descargar solo los 3 archivos más recientes; None = todos

# Palabras clave opcionales para excluir obras menores aunque superen el metraje
PALABRAS_EXCLUIR_OBRA: tuple[str, ...] = (
    "demolicion",
    "letrero",
    "valla",
    "muro perimetral",
)

# ==============================================================================
# CONSTANTES INTERNAS Y CONFIGURACIÓN DE LOGGING
# ==============================================================================

EXTENSIONES_VALIDAS: tuple[str, ...] = (".csv", ".xlsx", ".xls")
CODIFICACIONES_CANDIDATAS: tuple[str, ...] = ("utf-8-sig", "utf-8", "cp1252", "latin-1", "iso-8859-1")

HEADERS_HTTP: dict[str, str] = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/124.0.0.0 Safari/537.36"
    ),
    "Accept": "application/json, text/html, application/xhtml+xml, */*;q=0.8",
    "Accept-Language": "es-DO,es;q=0.9,en;q=0.8",
}

COLUMNAS_CANONICAS: list[str] = [
    "Codigo_Licencia",
    "Fecha_Emision",
    "Anio",
    "Propietario_Constructora",
    "Tipo_Obra",
    "Provincia",
    "Municipio",
    "Metros_Cuadrados",
    "Monto_Inversion",
    "Archivo_Origen",
]

MESES_ES: dict[str, int] = {
    "ene": 1, "enero": 1,
    "feb": 2, "febrero": 2,
    "mar": 3, "marzo": 3,
    "abr": 4, "abril": 4,
    "may": 5, "mayo": 5,
    "jun": 6, "junio": 6,
    "jul": 7, "julio": 7,
    "ago": 8, "agosto": 8,
    "sep": 9, "sept": 9, "septiembre": 9, "setiembre": 9,
    "oct": 10, "octubre": 10,
    "nov": 11, "noviembre": 11,
    "dic": 12, "diciembre": 12,
}


@dataclass(frozen=True)
class RecursoDatos:
    """Representa un recurso descargable detectado en Datos Abiertos RD."""
    url: str
    nombre: str
    formato: str
    fecha_actualizacion: str = ""


@dataclass
class EstadisticasETL:
    """Acumulador auditable de métricas y anomalías del pipeline."""
    archivos_detectados: int = 0
    archivos_descargados: int = 0
    archivos_procesados: int = 0
    archivos_con_error: int = 0
    filas_leidas_brutas: int = 0
    filas_sin_constructora: int = 0
    anomalias_metros: int = 0
    anomalias_monto: int = 0
    anomalias_fecha: int = 0
    filas_descartadas_anio: int = 0
    filas_descartadas_metros: int = 0
    filas_descartadas_exclusion: int = 0
    duplicados_eliminados: int = 0
    filas_finales_proyectos: int = 0
    total_constructoras_ranking: int = 0
    advertencias: list[str] = field(default_factory=list)


def configurar_logger(ruta_log: str) -> logging.Logger:
    """Inicializa el logger con salida simultánea a archivo (proceso.log) y consola."""
    logger = logging.getLogger("MIVED_ETL")
    logger.setLevel(logging.INFO)
    logger.handlers.clear()

    formato = logging.Formatter(
        fmt="%(asctime)s | %(levelname)-8s | %(funcName)s | %(message)s",
        datefmt="%Y-%m-%d %H:%M:%S",
    )

    file_handler = logging.FileHandler(ruta_log, mode="w", encoding="utf-8")
    file_handler.setLevel(logging.INFO)
    file_handler.setFormatter(formato)

    console_handler = logging.StreamHandler(sys.stdout)
    console_handler.setLevel(logging.INFO)
    console_handler.setFormatter(formato)

    logger.addHandler(file_handler)
    logger.addHandler(console_handler)
    return logger


# ==============================================================================
# UTILIDADES DE TEXTO Y NORMALIZACIÓN
# ==============================================================================

def quitar_acentos(texto: str) -> str:
    """Elimina signos diacríticos conservando caracteres alfanuméricos base."""
    normalizado = unicodedata.normalize("NFKD", texto)
    return "".join(c for c in normalizado if not unicodedata.combining(c))


def normalizar_clave_columna(nombre_col: object) -> str:
    """Normaliza un encabezado de columna a snake_case ASCII para comparación."""
    texto = quitar_acentos(str(nombre_col or "")).lower().strip()
    texto = re.sub(r"[²]", "2", texto)
    texto = re.sub(r"[^a-z0-9]+", "_", texto)
    return texto.strip("_")


def sanitizar_nombre_archivo(nombre: str) -> str:
    """Convierte un texto arbitrario en un nombre de archivo seguro para el SO."""
    base = quitar_acentos(unquote(nombre)).strip()
    base = re.sub(r"[^\w.\-]+", "_", base)
    base = re.sub(r"_+", "_", base).strip("_")
    return base or f"recurso_{int(time.time())}.csv"


def normalizar_nombre_empresa(nombre: object) -> str:
    """
    Genera una clave canónica de agrupación para constructoras/propietarios,
    absorbiendo diferencias de puntuación en sufijos societarios (S.R.L., S.A., etc.).
    """
    if pd.isna(nombre):
        return ""
    texto = quitar_acentos(str(nombre)).upper().strip()
    texto = re.sub(r"\s+", " ", texto)
    # Unificar sufijos societarios frecuentes en República Dominicana
    texto = re.sub(r"\bS\s*\.?\s*R\s*\.?\s*L\s*\.?\b", "SRL", texto)
    texto = re.sub(r"\bS\s*\.?\s*A\s*\.?\s*S\s*\.?\b", "SAS", texto)
    texto = re.sub(r"\bS\s*\.?\s*A\s*\.?\b", "SA", texto)
    texto = re.sub(r"\bE\s*\.?\s*I\s*\.?\s*R\s*\.?\s*L\s*\.?\b", "EIRL", texto)
    texto = re.sub(r"\bC\s*\.?\s*(?:POR|X)\s*A\s*\.?\b", "CXA", texto)
    texto = re.sub(r"[.,;:\"'()]+", " ", texto)
    texto = re.sub(r"\s+", " ", texto).strip()
    return texto


def limpiar_nombre_empresa_display(nombre: object) -> str:
    """Devuelve una representación legible y limpia del nombre de empresa."""
    if pd.isna(nombre):
        return ""
    texto = re.sub(r"\s+", " ", str(nombre)).strip()
    return texto


# ==============================================================================
# MÓDULO 1 - EXTRACCIÓN MIVED (DATOS ABIERTOS RD)
# ==============================================================================

def crear_sesion_http() -> requests.Session:
    """Crea una sesión HTTP reutilizable con encabezados estándar."""
    sesion = requests.Session()
    sesion.headers.update(HEADERS_HTTP)
    return sesion


def peticion_con_reintentos(
    sesion: requests.Session,
    url: str,
    timeout: int,
    max_reintentos: int,
    logger: logging.Logger,
    stream: bool = False,
) -> requests.Response:
    """
    Ejecuta una petición GET validando código HTTP 200 y reintentando hasta
    `max_reintentos` veces ante timeouts o fallos transitorios de red.
    """
    ultimo_error: Exception | None = None

    for intento in range(1, max_reintentos + 1):
        try:
            respuesta = sesion.get(url, timeout=timeout, stream=stream, allow_redirects=True)
            if respuesta.status_code == 200:
                return respuesta

            mensaje_http = f"HTTP {respuesta.status_code} al consultar {url}"
            if respuesta.status_code in (429, 500, 502, 503, 504):
                logger.warning("%s (intento %d/%d). Reintentando...", mensaje_http, intento, max_reintentos)
                ultimo_error = requests.HTTPError(mensaje_http, response=respuesta)
            else:
                # Códigos 4xx no transitorios (404, 403, etc.) se registran y detienen reintentos
                raise requests.HTTPError(mensaje_http, response=respuesta)

        except requests.exceptions.Timeout as exc:
            ultimo_error = exc
            logger.warning("Timeout (%ds) en %s (intento %d/%d).", timeout, url, intento, max_reintentos)
        except requests.exceptions.ConnectionError as exc:
            ultimo_error = exc
            logger.warning("Error de conexión en %s (intento %d/%d): %s", url, intento, max_reintentos, exc)
        except requests.exceptions.RequestException as exc:
            ultimo_error = exc
            logger.error("Error HTTP no recuperable en %s: %s", url, exc)
            break

        if intento < max_reintentos:
            espera = min(2 ** intento, 10)
            time.sleep(espera)

    raise RuntimeError(f"Fallo definitivo tras {max_reintentos} intentos en {url}: {ultimo_error}")


def _es_recurso_tabular(url: str, formato: str = "") -> tuple[bool, str]:
    """Determina si un enlace o recurso CKAN corresponde a CSV o Excel."""
    fmt = formato.lower().strip().lstrip(".")
    ruta = urlparse(url).path.lower()

    for ext in EXTENSIONES_VALIDAS:
        ext_sin_punto = ext.lstrip(".")
        if fmt == ext_sin_punto or ruta.endswith(ext):
            return True, ext_sin_punto
    return False, fmt


def descubrir_recursos_ckan(
    sesion: requests.Session,
    ckan_api_url: str,
    logger: logging.Logger,
) -> list[RecursoDatos]:
    """Consulta la API CKAN de Datos Abiertos RD para obtener metadatos exactos de recursos."""
    recursos: list[RecursoDatos] = []
    try:
        logger.info("Consultando API CKAN de Datos Abiertos: %s", ckan_api_url)
        resp = peticion_con_reintentos(
            sesion=sesion,
            url=ckan_api_url,
            timeout=TIMEOUT_SEGUNDOS,
            max_reintentos=MAX_REINTENTOS,
            logger=logger,
        )
        payload = resp.json()
        if not payload.get("success"):
            logger.warning("La API CKAN respondió success=False; se recurrirá a scraping HTML.")
            return recursos

        lista_raw = payload.get("result", {}).get("resources", [])
        for item in lista_raw:
            url_recurso = (item.get("url") or "").strip()
            if not url_recurso:
                continue
            es_valido, formato_norm = _es_recurso_tabular(url_recurso, item.get("format") or "")
            if not es_valido:
                continue

            nombre_recurso = (item.get("name") or Path(urlparse(url_recurso).path).name or "licencias_mived").strip()
            fecha_mod = (item.get("last_modified") or item.get("created") or "").strip()
            recursos.append(
                RecursoDatos(
                    url=url_recurso,
                    nombre=nombre_recurso,
                    formato=formato_norm,
                    fecha_actualizacion=fecha_mod,
                )
            )
        logger.info("API CKAN devolvió %d recursos tabulares (CSV/XLS/XLSX).", len(recursos))
    except Exception as exc:
        logger.warning("No se pudo obtener el listado vía API CKAN (%s). Activando scraping HTML.", exc)

    return recursos


def descubrir_recursos_html(
    sesion: requests.Session,
    dataset_url: str,
    logger: logging.Logger,
) -> list[RecursoDatos]:
    """Extrae enlaces de descarga CSV/XLSX mediante BeautifulSoup sobre la página del dataset."""
    recursos: list[RecursoDatos] = []
    try:
        logger.info("Ejecutando scraping estructurado en: %s", dataset_url)
        resp = peticion_con_reintentos(
            sesion=sesion,
            url=dataset_url,
            timeout=TIMEOUT_SEGUNDOS,
            max_reintentos=MAX_REINTENTOS,
            logger=logger,
        )
        soup = BeautifulSoup(resp.text, "html.parser")

        # En portales CKAN los archivos suelen residir en li.resource-item o enlaces directos
        contenedores = soup.select("li.resource-item")
        enlaces_candidatos: list[tuple[str, str, str]] = []

        if contenedores:
            for item in contenedores:
                titulo_el = item.select_one("a.heading")
                titulo = titulo_el.get_text(" ", strip=True) if titulo_el else ""
                formato_el = item.select_one("span.format-label")
                formato_txt = formato_el.get_text(strip=True) if formato_el else ""
                for link in item.select("a[href]"):
                    href = (link.get("href") or "").strip()
                    if href:
                        enlaces_candidatos.append((urljoin(dataset_url, href), titulo, formato_txt))
        else:
            for link in soup.select("a[href]"):
                href = (link.get("href") or "").strip()
                texto = link.get_text(" ", strip=True)
                if href:
                    enlaces_candidatos.append((urljoin(dataset_url, href), texto, ""))

        urls_vistas: set[str] = set()
        for url_abs, nombre, fmt in enlaces_candidatos:
            if url_abs in urls_vistas:
                continue
            es_valido, formato_norm = _es_recurso_tabular(url_abs, fmt)
            if not es_valido:
                continue
            urls_vistas.add(url_abs)
            nombre_limpio = nombre or Path(urlparse(url_abs).path).name
            recursos.append(RecursoDatos(url=url_abs, nombre=nombre_limpio, formato=formato_norm))

        logger.info("Scraping HTML detectó %d recursos tabulares.", len(recursos))
    except Exception as exc:
        logger.error("Error durante el scraping HTML de %s: %s", dataset_url, exc)

    return recursos


def obtener_lista_recursos(
    sesion: requests.Session,
    logger: logging.Logger,
) -> list[RecursoDatos]:
    """Combina CKAN API y scraping HTML, ordenando del más reciente al más antiguo."""
    recursos = descubrir_recursos_ckan(sesion, CKAN_API_URL, logger)
    if not recursos:
        recursos = descubrir_recursos_html(sesion, DATASET_URL, logger)

    # Deduplicar por URL conservando el orden y ordenando por fecha_actualizacion descendente si existe
    unicos: dict[str, RecursoDatos] = {}
    for r in recursos:
        if r.url not in unicos:
            unicos[r.url] = r

    ordenados = sorted(
        unicos.values(),
        key=lambda r: (r.fecha_actualizacion or "", r.nombre),
        reverse=True,
    )

    if SOLO_MAS_RECIENTES is not None and SOLO_MAS_RECIENTES > 0:
        ordenados = ordenados[:SOLO_MAS_RECIENTES]
        logger.info("Limitando procesamiento a los %d recursos más recientes.", len(ordenados))

    return ordenados


def descargar_recurso(
    sesion: requests.Session,
    recurso: RecursoDatos,
    carpeta_destino: Path,
    logger: logging.Logger,
) -> Path | None:
    """Descarga un recurso CSV/XLSX a `carpeta_destino` validando HTTP 200 y tamaño no vacío."""
    carpeta_destino.mkdir(parents=True, exist_ok=True)
    nombre_url = Path(urlparse(recurso.url).path).name
    nombre_base = sanitizar_nombre_archivo(nombre_url or f"{recurso.nombre}.{recurso.formato}")
    if not nombre_base.lower().endswith(EXTENSIONES_VALIDAS):
        nombre_base = f"{nombre_base}.{recurso.formato or 'csv'}"

    ruta_archivo = carpeta_destino / nombre_base

    try:
        logger.info("Descargando [%s] desde %s", recurso.formato.upper(), recurso.url)
        resp = peticion_con_reintentos(
            sesion=sesion,
            url=recurso.url,
            timeout=TIMEOUT_SEGUNDOS,
            max_reintentos=MAX_REINTENTOS,
            logger=logger,
            stream=True,
        )

        # Detectar si el servidor devolvió una página HTML de error en lugar del archivo
        content_type = (resp.headers.get("Content-Type") or "").lower()
        if "text/html" in content_type and not recurso.url.lower().endswith(".html"):
            logger.warning("Respuesta HTML inesperada para %s (Content-Type=%s). Omitiendo.", recurso.url, content_type)
            return None

        bytes_escritos = 0
        with open(ruta_archivo, "wb") as archivo_out:
            for chunk in resp.iter_content(chunk_size=65536):
                if chunk:
                    archivo_out.write(chunk)
                    bytes_escritos += len(chunk)

        if bytes_escritos == 0:
            logger.warning("Archivo descargado vacío (0 bytes): %s", ruta_archivo)
            ruta_archivo.unlink(missing_ok=True)
            return None

        logger.info("Archivo guardado correctamente: %s (%.2f KB)", ruta_archivo, bytes_escritos / 1024.0)
        return ruta_archivo
    except Exception as exc:
        logger.error("Error al descargar %s: %s", recurso.url, exc)
        return None


# ==============================================================================
# MÓDULO 2 - LIMPIEZA Y NORMALIZACIÓN (PANDAS)
# ==============================================================================

def _detectar_delimitador_csv(muestra_texto: str) -> str:
    """Detecta el delimitador más probable de un archivo CSV."""
    try:
        dialecto = csv.Sniffer().sniff(muestra_texto, delimiters=",;\t|")
        return dialecto.delimiter
    except csv.Error:
        conteos = {sep: muestra_texto.count(sep) for sep in (",", ";", "\t", "|")}
        mejor = max(conteos, key=conteos.get)
        return mejor if conteos[mejor] > 0 else ","


def _es_fila_encabezado(valores: Iterable[object]) -> bool:
    """Evalúa si una fila de Excel contiene nombres de columnas reconocibles de MIVED."""
    palabras_clave = {
        "provincia", "municipio", "obra", "metros", "superficie", "area",
        "monto", "inversion", "presupuesto", "propietario", "constructora",
        "solicitante", "fecha", "licencia", "codigo", "proyecto",
    }
    coincidencias = 0
    for val in valores:
        clave = normalizar_clave_columna(val)
        if any(pk in clave for pk in palabras_clave):
            coincidencias += 1
    return coincidencias >= 2


def leer_archivo_tabular(ruta: Path, logger: logging.Logger) -> pd.DataFrame:
    """
    Lee archivos CSV (con autodetección de codificación y separador) o Excel
    (.xlsx / .xls), consolidando múltiples hojas si aplica.
    """
    sufijo = ruta.suffix.lower()

    if sufijo == ".csv":
        ultimo_error: Exception | None = None
        for codificacion in CODIFICACIONES_CANDIDATAS:
            try:
                with open(ruta, "r", encoding=codificacion, errors="strict") as f:
                    muestra = f.read(8192)
                delimitador = _detectar_delimitador_csv(muestra)
                df = pd.read_csv(
                    ruta,
                    encoding=codificacion,
                    sep=delimitador,
                    dtype=str,
                    keep_default_na=False,
                    on_bad_lines="warn",
                )
                logger.info(
                    "CSV leído con éxito (%s | codificación=%s | sep=%r | filas=%d)",
                    ruta.name, codificacion, delimitador, len(df),
                )
                return df
            except UnicodeDecodeError as exc:
                ultimo_error = exc
                continue
            except Exception as exc:
                ultimo_error = exc
                logger.warning("Fallo leyendo CSV %s con %s: %s", ruta.name, codificacion, exc)

        # Último recurso tolerante a bytes corruptos
        try:
            df = pd.read_csv(
                ruta,
                encoding="latin-1",
                sep=None,
                engine="python",
                dtype=str,
                keep_default_na=False,
            )
            logger.warning("CSV %s leído en modo tolerante (latin-1). Filas=%d", ruta.name, len(df))
            return df
        except Exception as exc:
            raise RuntimeError(f"No fue posible leer el CSV {ruta.name}: {ultimo_error or exc}") from exc

    if sufijo in (".xlsx", ".xls"):
        motor = "openpyxl" if sufijo == ".xlsx" else "xlrd"
        try:
            xls = pd.ExcelFile(ruta, engine=motor)
            hojas_df: list[pd.DataFrame] = []

            for nombre_hoja in xls.sheet_names:
                preview = pd.read_excel(xls, sheet_name=nombre_hoja, header=None, nrows=15, dtype=str)
                if preview.empty:
                    continue

                indice_header = 0
                for idx in range(len(preview)):
                    if _es_fila_encabezado(preview.iloc[idx].tolist()):
                        indice_header = idx
                        break

                df_hoja = pd.read_excel(
                    xls,
                    sheet_name=nombre_hoja,
                    header=indice_header,
                    dtype=str,
                    keep_default_na=False,
                )
                df_hoja = df_hoja.dropna(how="all")
                if not df_hoja.empty:
                    hojas_df.append(df_hoja)

            if not hojas_df:
                logger.warning("El archivo Excel %s no contiene hojas con datos.", ruta.name)
                return pd.DataFrame()

            df_total = pd.concat(hojas_df, ignore_index=True)
            logger.info(
                "Excel leído con éxito (%s | hojas=%d | filas=%d)",
                ruta.name, len(hojas_df), len(df_total),
            )
            return df_total
        except Exception as exc:
            raise RuntimeError(f"Error leyendo Excel {ruta.name} con motor {motor}: {exc}") from exc

    raise ValueError(f"Extensión de archivo no soportada: {ruta.name}")


def _mapear_columna_individual(clave_norm: str) -> str | None:
    """Asigna una columna normalizada a su nombre canónico estándar del pipeline."""
    # Orden intencional de mayor especificidad a menor especificidad
    if any(p in clave_norm for p in ("no_licencia", "num_licencia", "numero_licencia", "codigo_licencia", "expediente", "codigo", "licencia_no")):
        return "Codigo_Licencia"
    if any(p in clave_norm for p in ("fecha_emision", "fecha_de_emision", "fecha_aprobacion", "fecha_licencia", "fecha_registro", "fecha")):
        return "Fecha_Emision"
    if clave_norm in ("anio", "ano", "year", "periodo"):
        return "Anio"
    if any(p in clave_norm for p in (
        "propietario_constructora", "constructora", "constructor", "empresa",
        "razon_social", "solicitante", "propietario", "ingeniero", "responsable",
        "promotor", "titular", "beneficiario", "contratista", "adjudicatario"
    )):
        return "Propietario_Constructora"
    if any(p in clave_norm for p in ("tipo_de_obra", "tipo_obra", "tipo_proyecto", "tipo_construccion", "categoria_obra", "uso_obra", "tipo", "clasificacion", "destino")):
        return "Tipo_Obra"
    if "provincia" in clave_norm or clave_norm == "prov":
        return "Provincia"
    if any(p in clave_norm for p in ("municipio", "distrito_municipal", "demarcacion", "localidad", "ciudad")):
        return "Municipio"
    if any(p in clave_norm for p in ("metros_cuadrados", "metro_cuadrado", "m2", "area_construccion", "area_total", "superficie", "metros", "area")):
        return "Metros_Cuadrados"
    if any(p in clave_norm for p in ("monto_de_inversion", "monto_inversion", "inversion", "monto_obra", "presupuesto", "valor_obra", "monto", "costo_estimado", "costo")):
        return "Monto_Inversion"
    return None


def estandarizar_columnas(df: pd.DataFrame, nombre_archivo: str, logger: logging.Logger) -> pd.DataFrame:
    """
    Renombra y consolida columnas heterogéneas al esquema canónico estándar.
    Si varias columnas origen mapean al mismo campo, combina valores no vacíos.
    """
    resultado = pd.DataFrame(index=df.index)
    asignaciones: dict[str, list[str]] = {}

    for col in df.columns:
        clave = normalizar_clave_columna(col)
        destino = _mapear_columna_individual(clave)
        if destino:
            asignaciones.setdefault(destino, []).append(str(col))

    for col_canonica in COLUMNAS_CANONICAS:
        if col_canonica == "Archivo_Origen":
            resultado[col_canonica] = nombre_archivo
            continue

        origenes = asignaciones.get(col_canonica, [])
        if not origenes:
            resultado[col_canonica] = ""
        elif len(origenes) == 1:
            resultado[col_canonica] = df[origenes[0]].astype(str).str.strip()
        else:
            # Fusiona columnas duplicadas/sinónimas tomando el primer valor no vacío por fila
            serie_combinada = pd.Series("", index=df.index, dtype="object")
            for col_orig in origenes:
                cand = df[col_orig].astype(str).str.strip()
                mascara = (serie_combinada == "") & (cand != "") & (cand.str.lower() != "nan")
                serie_combinada = serie_combinada.where(~mascara, cand)
            resultado[col_canonica] = serie_combinada

    logger.info(
        "Mapeo de columnas para %s: %s",
        nombre_archivo,
        {k: v for k, v in asignaciones.items()},
    )
    return resultado


def limpiar_valor_numerico(valor: object) -> float | None:
    """
    Convierte representaciones monetarias o de superficie en float.
    Soporta símbolos ('RD$', 'US$', '$', 'DOP', 'm²'), espacios y separadores
    tanto anglosajones (1,250.50) como latinos/europeos (1.250,50).
    """
    if valor is None or (isinstance(valor, float) and pd.isna(valor)):
        return None

    texto = str(valor).strip()
    if not texto or texto.lower() in {"nan", "none", "null", "n/a", "na", "-", "--"}:
        return None

    # Eliminar monedas, unidades y espacios no separables
    texto = texto.replace("\xa0", "").replace(" ", "")
    texto = re.sub(r"(?i)(rd\$|us\$|dop|usd|m2|m²|mts2|mts|\$|€)", "", texto)
    texto = re.sub(r"[^0-9,.\-]", "", texto)

    if not texto or texto in {"-", ".", ","}:
        return None

    tiene_coma = "," in texto
    tiene_punto = "." in texto

    if tiene_coma and tiene_punto:
        # El último separador indica el decimal
        if texto.rfind(",") > texto.rfind("."):
            texto = texto.replace(".", "").replace(",", ".")
        else:
            texto = texto.replace(",", "")
    elif tiene_coma:
        partes = texto.split(",")
        if len(partes) == 2 and len(partes[1]) in (1, 2):
            texto = texto.replace(",", ".")
        else:
            texto = texto.replace(",", "")
    elif tiene_punto:
        partes = texto.split(".")
        # Si hay múltiples puntos (ej. 1.250.000), todos son separadores de miles
        if len(partes) > 2:
            texto = texto.replace(".", "")

    try:
        numero = float(texto)
        return numero if numero >= 0 else None
    except ValueError:
        return None


def parsear_fecha(valor: object) -> pd.Timestamp | None:
    """Parsea múltiples formatos de fecha (ISO, DD/MM/YYYY, meses en español, serial Excel)."""
    if valor is None or (isinstance(valor, float) and pd.isna(valor)):
        return None

    texto = str(valor).strip()
    if not texto or texto.lower() in {"nan", "none", "null", "nat", "n/a", "-"}:
        return None

    # Serial numérico de Excel (ej. 45658)
    if re.fullmatch(r"\d{5}(\.\d+)?", texto):
        try:
            serial = float(texto)
            if 30000 <= serial <= 65000:
                return pd.to_datetime(serial, unit="D", origin="1899-12-30")
        except Exception:
            pass

    # Reemplazar nombres de meses en español si aparecen (ej. "15-ene-2025" o "15 de marzo de 2025")
    texto_norm = quitar_acentos(texto.lower())
    texto_norm = re.sub(r"\bde\b", " ", texto_norm)
    for mes_txt, mes_num in MESES_ES.items():
        if re.search(rf"\b{mes_txt}\b", texto_norm):
            texto_norm = re.sub(rf"\b{mes_txt}\b", f"{mes_num:02d}", texto_norm)
            break

    # Intentar ISO YYYY-MM-DD primero sin dayfirst
    if re.match(r"^\d{4}[-/]\d{1,2}[-/]\d{1,2}", texto_norm):
        fecha = pd.to_datetime(texto_norm, errors="coerce", dayfirst=False)
        if pd.notna(fecha):
            return fecha

    fecha = pd.to_datetime(texto_norm, errors="coerce", dayfirst=True)
    return fecha if pd.notna(fecha) else None


def _extraer_anio_desde_texto(texto: str) -> int | None:
    """Extrae un año plausible (2000-2035) de una cadena o nombre de archivo."""
    coincidencias = re.findall(r"\b(20[0-3]\d)\b", str(texto or ""))
    if coincidencias:
        return int(coincidencias[-1])
    return None


def limpiar_y_filtrar_dataframe(
    df_bruto: pd.DataFrame,
    stats: EstadisticasETL,
    logger: logging.Logger,
) -> pd.DataFrame:
    """
    Aplica limpieza tipada, registra anomalías y ejecuta los filtros B2B
    configurados (`MIN_METROS` y `AÑO_MINIMO`).
    """
    if df_bruto.empty:
        return df_bruto

    df = df_bruto.copy()
    stats.filas_leidas_brutas += len(df)

    # 1. Limpieza de empresa / propietario
    df["Propietario_Constructora"] = df["Propietario_Constructora"].apply(limpiar_nombre_empresa_display)
    mascara_sin_empresa = df["Propietario_Constructora"].isin(["", "nan", "None", "N/A", "NA"])
    stats.filas_sin_constructora += int(mascara_sin_empresa.sum())
    if mascara_sin_empresa.any():
        logger.warning(
            "Se detectaron %d filas sin nombre de Propietario/Constructora (serán descartadas).",
            int(mascara_sin_empresa.sum()),
        )
    df = df.loc[~mascara_sin_empresa].copy()

    # 2. Conversión numérica de Metros Cuadrados y Monto de Inversión
    df["Metros_Cuadrados"] = df["Metros_Cuadrados"].apply(limpiar_valor_numerico)
    df["Monto_Inversion"] = df["Monto_Inversion"].apply(limpiar_valor_numerico)

    anomalias_m2 = int(df["Metros_Cuadrados"].isna().sum())
    anomalias_monto = int(df["Monto_Inversion"].isna().sum())
    stats.anomalias_metros += anomalias_m2
    stats.anomalias_monto += anomalias_monto

    if anomalias_m2 > 0:
        logger.warning("Anomalía de datos: %d filas con 'Metros_Cuadrados' nulo o no numérico.", anomalias_m2)
    if anomalias_monto > 0:
        logger.info("Observación de datos: %d filas sin 'Monto_Inversion' válido (se asignará 0.0 para agregación).", anomalias_monto)

    df["Monto_Inversion"] = df["Monto_Inversion"].fillna(0.0).astype(float)

    # 3. Normalización de Fechas y Año
    fechas_parseadas = df["Fecha_Emision"].apply(parsear_fecha)
    anios_desde_fecha = fechas_parseadas.apply(lambda f: int(f.year) if pd.notna(f) else None)
    anios_col = df["Anio"].apply(_extraer_anio_desde_texto)
    anios_archivo = df["Archivo_Origen"].apply(_extraer_anio_desde_texto)

    df["Fecha_Emision"] = fechas_parseadas
    df["Anio"] = anios_desde_fecha.combine_first(anios_col).combine_first(anios_archivo)

    anomalias_fecha = int(df["Anio"].isna().sum())
    stats.anomalias_fecha += anomalias_fecha
    if anomalias_fecha > 0:
        logger.warning("Anomalía de datos: %d filas sin fecha ni año identificable.", anomalias_fecha)

    # Normalizar textos descriptivos
    for col_txt, default_txt in (
        ("Provincia", "No Especificada"),
        ("Municipio", "No Especificado"),
        ("Tipo_Obra", "Construcción General"),
        ("Codigo_Licencia", ""),
    ):
        df[col_txt] = (
            df[col_txt]
            .astype(str)
            .str.strip()
            .replace({"": default_txt, "nan": default_txt, "None": default_txt, "N/A": default_txt})
        )

    # 4. Aplicar filtro de Año mínimo
    total_antes_anio = len(df)
    df = df[df["Anio"].notna() & (df["Anio"] >= AÑO_MINIMO)].copy()
    df["Anio"] = df["Anio"].astype(int)
    descartados_anio = total_antes_anio - len(df)
    stats.filas_descartadas_anio += descartados_anio
    logger.info("Filtro AÑO_MINIMO >= %d: conservadas %d filas (descartadas %d).", AÑO_MINIMO, len(df), descartados_anio)

    # 5. Aplicar filtro de Metros Cuadrados mínimos
    total_antes_metros = len(df)
    df = df[df["Metros_Cuadrados"].notna() & (df["Metros_Cuadrados"] >= MIN_METROS)].copy()
    df["Metros_Cuadrados"] = df["Metros_Cuadrados"].astype(float)
    descartados_metros = total_antes_metros - len(df)
    stats.filas_descartadas_metros += descartados_metros
    logger.info("Filtro MIN_METROS >= %.2f m²: conservadas %d filas (descartadas %d).", MIN_METROS, len(df), descartados_metros)

    # 6. Filtro opcional de exclusión de obras no relevantes
    if PALABRAS_EXCLUIR_OBRA:
        patron_exclusion = "|".join(re.escape(quitar_acentos(p.lower())) for p in PALABRAS_EXCLUIR_OBRA)
        tipo_norm = df["Tipo_Obra"].apply(lambda x: quitar_acentos(str(x).lower()))
        mascara_excluir = tipo_norm.str.contains(patron_exclusion, regex=True, na=False)
        excluidos = int(mascara_excluir.sum())
        if excluidos > 0:
            stats.filas_descartadas_exclusion += excluidos
            df = df.loc[~mascara_excluir].copy()
            logger.info("Filtro de exclusión por tipo de obra: descartadas %d filas.", excluidos)

    return df


# ==============================================================================
# MÓDULO 3 - DEDUPLICACIÓN, AGREGACIÓN Y EXPORTACIÓN EXCEL
# ==============================================================================

def deduplicar_proyectos(df: pd.DataFrame, stats: EstadisticasETL, logger: logging.Logger) -> pd.DataFrame:
    """Elimina registros duplicados entre archivos mensuales/anuales o re-emisiones."""
    if df.empty:
        return df

    df = df.copy()
    df["_Empresa_Norm"] = df["Propietario_Constructora"].apply(normalizar_nombre_empresa)
    df["_Fecha_Clave"] = df["Fecha_Emision"].apply(
        lambda f: f.strftime("%Y-%m-%d") if pd.notna(f) else ""
    )

    antes = len(df)

    # Primero deduplicar por código de licencia si existe
    con_codigo = df[df["Codigo_Licencia"] != ""].drop_duplicates(
        subset=["Codigo_Licencia", "_Empresa_Norm"],
        keep="first",
    )
    sin_codigo = df[df["Codigo_Licencia"] == ""].drop_duplicates(
        subset=["_Empresa_Norm", "_Fecha_Clave", "Provincia", "Municipio", "Tipo_Obra", "Metros_Cuadrados"],
        keep="first",
    )

    df_dedup = pd.concat([con_codigo, sin_codigo], ignore_index=True)

    # Ordenar cronológicamente y por metraje descendente
    df_dedup = df_dedup.sort_values(
        by=["Anio", "Fecha_Emision", "Metros_Cuadrados"],
        ascending=[False, False, False],
        na_position="last",
    ).reset_index(drop=True)

    duplicados = antes - len(df_dedup)
    stats.duplicados_eliminados = duplicados
    stats.filas_finales_proyectos = len(df_dedup)
    logger.info("Deduplicación completada: %d duplicados removidos, %d proyectos únicos.", duplicados, len(df_dedup))
    return df_dedup


def generar_ranking_constructoras(df_proyectos: pd.DataFrame, stats: EstadisticasETL, logger: logging.Logger) -> pd.DataFrame:
    """Agrupa por empresa constructora/solicitante sumando metros cuadrados y montos."""
    if df_proyectos.empty:
        return pd.DataFrame(
            columns=[
                "Posicion",
                "Empresa_Constructora",
                "Cantidad_Proyectos",
                "Total_Metros_Cuadrados",
                "Promedio_Metros_Proyecto",
                "Monto_Total_Inversion",
                "Provincias_Activas",
                "Tipos_Obra",
                "Ultima_Licencia",
            ]
        )

    def _nombre_mas_frecuente(serie: pd.Series) -> str:
        modos = serie.mode()
        return str(modos.iloc[0]) if not modos.empty else str(serie.iloc[0])

    def _unicos_unidos(serie: pd.Series, limite: int = 5) -> str:
        valores = [str(v).strip() for v in serie if str(v).strip() and str(v).strip() != "No Especificada"]
        unicos = list(dict.fromkeys(valores))
        if len(unicos) > limite:
            return ", ".join(unicos[:limite]) + f" (+{len(unicos) - limite})"
        return ", ".join(unicos) if unicos else "No Especificado"

    agrupado = (
        df_proyectos.groupby("_Empresa_Norm", as_index=False)
        .agg(
            Empresa_Constructora=("Propietario_Constructora", _nombre_mas_frecuente),
            Cantidad_Proyectos=("Metros_Cuadrados", "count"),
            Total_Metros_Cuadrados=("Metros_Cuadrados", "sum"),
            Promedio_Metros_Proyecto=("Metros_Cuadrados", "mean"),
            Monto_Total_Inversion=("Monto_Inversion", "sum"),
            Provincias_Activas=("Provincia", _unicos_unidos),
            Tipos_Obra=("Tipo_Obra", _unicos_unidos),
            Ultima_Licencia=("Fecha_Emision", "max"),
        )
        .sort_values(
            by=["Total_Metros_Cuadrados", "Cantidad_Proyectos", "Monto_Total_Inversion"],
            ascending=[False, False, False],
        )
        .reset_index(drop=True)
    )

    agrupado.insert(0, "Posicion", range(1, len(agrupado) + 1))
    agrupado = agrupado.drop(columns=["_Empresa_Norm"])

    stats.total_constructoras_ranking = len(agrupado)
    logger.info("Ranking generado con %d empresas constructoras activas.", len(agrupado))
    return agrupado


def _formatear_hoja_excel(
    ws: Worksheet,
    df: pd.DataFrame,
    columnas_moneda: set[str],
    columnas_metros: set[str],
    columnas_enteros: set[str],
    columnas_fecha: set[str],
) -> None:
    """Aplica diseño profesional en openpyxl: encabezados, zebra striping, formatos numéricos y autoajuste."""
    # Paleta corporativa sobria (Slate / Navy)
    fill_header = PatternFill(start_color="1E293B", end_color="1E293B", fill_type="solid")
    fill_zebra = PatternFill(start_color="F8FAFC", end_color="F8FAFC", fill_type="solid")
    font_header = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
    font_body = Font(name="Calibri", size=10, color="0F172A")
    borde_sutil = Border(
        left=Side(style="thin", color="E2E8F0"),
        right=Side(style="thin", color="E2E8F0"),
        top=Side(style="thin", color="E2E8F0"),
        bottom=Side(style="thin", color="E2E8F0"),
    )

    encabezados = list(df.columns)
    ws.append(encabezados)
    ws.row_dimensions[1].height = 28

    for col_idx in range(1, len(encabezados) + 1):
        celda = ws.cell(row=1, column=col_idx)
        celda.fill = fill_header
        celda.font = font_header
        celda.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        celda.border = borde_sutil

    # Escribir filas
    for row_idx, fila in enumerate(df.itertuples(index=False, name=None), start=2):
        valores_fila = []
        for col_nombre, valor in zip(encabezados, fila):
            if pd.isna(valor):
                valores_fila.append(None)
            elif isinstance(valor, pd.Timestamp):
                valores_fila.append(valor.to_pydatetime().date())
            else:
                valores_fila.append(valor)

        ws.append(valores_fila)
        ws.row_dimensions[row_idx].height = 21

        for col_idx, col_nombre in enumerate(encabezados, start=1):
            celda = ws.cell(row=row_idx, column=col_idx)
            celda.font = font_body
            celda.border = borde_sutil
            if row_idx % 2 == 1:
                celda.fill = fill_zebra

            if col_nombre in columnas_moneda:
                celda.number_format = '"RD$ "#,##0.00'
                celda.alignment = Alignment(horizontal="right", vertical="center")
            elif col_nombre in columnas_metros:
                celda.number_format = '#,##0.00" m²"'
                celda.alignment = Alignment(horizontal="right", vertical="center")
            elif col_nombre in columnas_enteros:
                celda.number_format = "#,##0"
                celda.alignment = Alignment(horizontal="center", vertical="center")
            elif col_nombre in columnas_fecha:
                celda.number_format = "yyyy-mm-dd"
                celda.alignment = Alignment(horizontal="center", vertical="center")
            else:
                celda.alignment = Alignment(horizontal="left", vertical="center")

    # Congelar encabezados y activar autofiltro
    ws.freeze_panes = "A2"
    if len(encabezados) > 0:
        ultima_col = get_column_letter(len(encabezados))
        ultima_fila = max(len(df) + 1, 1)
        ws.auto_filter.ref = f"A1:{ultima_col}{ultima_fila}"

    # Autoajuste inteligente del ancho de columnas
    for col_idx, col_nombre in enumerate(encabezados, start=1):
        letra = get_column_letter(col_idx)
        max_len = len(str(col_nombre))
        for cell in ws[letra]:
            if cell.row == 1:
                continue
            val = cell.value
            if val is not None:
                if col_nombre in columnas_moneda and isinstance(val, (int, float)):
                    texto_len = len(f"RD$ {val:,.2f}")
                elif col_nombre in columnas_metros and isinstance(val, (int, float)):
                    texto_len = len(f"{val:,.2f} m²")
                else:
                    texto_len = len(str(val))
                if texto_len > max_len:
                    max_len = texto_len
        ws.column_dimensions[letra].width = min(max(max_len + 4, 14), 52)


def exportar_excel(
    df_proyectos: pd.DataFrame,
    df_ranking: pd.DataFrame,
    ruta_salida: str,
    logger: logging.Logger,
) -> Path:
    """Genera el archivo Excel consolidado con las dos pestañas requeridas."""
    wb = Workbook()

    # Pestaña 1: Proyectos_Filtrados
    ws_proyectos = wb.active
    ws_proyectos.title = "Proyectos_Filtrados"

    cols_exportar = [
        "Codigo_Licencia",
        "Fecha_Emision",
        "Anio",
        "Propietario_Constructora",
        "Tipo_Obra",
        "Provincia",
        "Municipio",
        "Metros_Cuadrados",
        "Monto_Inversion",
        "Archivo_Origen",
    ]
    df_proj_limpio = df_proyectos[[c for c in cols_exportar if c in df_proyectos.columns]].copy()

    _formatear_hoja_excel(
        ws=ws_proyectos,
        df=df_proj_limpio,
        columnas_moneda={"Monto_Inversion"},
        columnas_metros={"Metros_Cuadrados"},
        columnas_enteros={"Anio"},
        columnas_fecha={"Fecha_Emision"},
    )

    # Pestaña 2: Ranking_Constructoras
    ws_ranking = wb.create_sheet(title="Ranking_Constructoras")
    _formatear_hoja_excel(
        ws=ws_ranking,
        df=df_ranking,
        columnas_moneda={"Monto_Total_Inversion"},
        columnas_metros={"Total_Metros_Cuadrados", "Promedio_Metros_Proyecto"},
        columnas_enteros={"Posicion", "Cantidad_Proyectos"},
        columnas_fecha={"Ultima_Licencia"},
    )

    ruta_final = Path(ruta_salida)
    wb.save(ruta_final)
    logger.info("Archivo Excel exportado correctamente en: %s", ruta_final.resolve())
    return ruta_final


# ==============================================================================
# ORQUESTADOR PRINCIPAL DEL PIPELINE ETL
# ==============================================================================

def ejecutar_pipeline() -> int:
    """Punto de entrada principal del proceso ETL."""
    logger = configurar_logger(ARCHIVO_LOG)
    stats = EstadisticasETL()
    inicio = time.perf_counter()

    logger.info("======================================================================")
    logger.info("INICIO PIPELINE ETL MIVED - PROSPECCIÓN B2B CONSTRUCCIÓN (RD)")
    logger.info(
        "Parámetros activos: MIN_METROS=%.2f | AÑO_MINIMO=%d | MAX_REINTENTOS=%d",
        MIN_METROS, AÑO_MINIMO, MAX_REINTENTOS,
    )
    logger.info("======================================================================")

    carpeta_raw = Path(CARPETA_RAW)
    carpeta_raw.mkdir(parents=True, exist_ok=True)
    sesion = crear_sesion_http()

    # 1. EXTRACCIÓN
    recursos = obtener_lista_recursos(sesion, logger)
    stats.archivos_detectados = len(recursos)

    archivos_locales: list[Path] = []
    if recursos:
        for recurso in recursos:
            ruta = descargar_recurso(sesion, recurso, carpeta_raw, logger)
            if ruta is not None:
                archivos_locales.append(ruta)
                stats.archivos_descargados += 1
    else:
        logger.warning(
            "No se detectaron enlaces nuevos en línea. Buscando archivos locales existentes en '%s'.",
            carpeta_raw,
        )
        archivos_locales = sorted(
            p for p in carpeta_raw.iterdir()
            if p.is_file() and p.suffix.lower() in EXTENSIONES_VALIDAS
        )

    if not archivos_locales:
        logger.error("No hay archivos disponibles para procesar ni en línea ni en '%s'. Abortando.", carpeta_raw)
        return 1

    # 2. LECTURA Y NORMALIZACIÓN
    frames_normalizados: list[pd.DataFrame] = []
    for ruta_archivo in archivos_locales:
        try:
            df_raw = leer_archivo_tabular(ruta_archivo, logger)
            if df_raw.empty:
                logger.warning("Archivo vacío omitido: %s", ruta_archivo.name)
                continue
            df_norm = estandarizar_columnas(df_raw, ruta_archivo.name, logger)
            frames_normalizados.append(df_norm)
            stats.archivos_procesados += 1
        except Exception as exc:
            stats.archivos_con_error += 1
            logger.error("Error procesando el archivo %s: %s", ruta_archivo.name, exc)

    if not frames_normalizados:
        logger.error("Ningún archivo pudo ser normalizado correctamente. Abortando exportación.")
        return 1

    df_consolidado = pd.concat(frames_normalizados, ignore_index=True)
    df_filtrado = limpiar_y_filtrar_dataframe(df_consolidado, stats, logger)

    # 3. DEDUPLICACIÓN, RANKING Y EXPORTACIÓN EXCEL
    if df_filtrado.empty:
        logger.warning(
            "Ningún registro cumplió los filtros (MIN_METROS >= %.2f, AÑO_MINIMO >= %d). "
            "Se generará el Excel con encabezados estructurados.",
            MIN_METROS, AÑO_MINIMO,
        )
        df_proyectos_unicos = pd.DataFrame(columns=COLUMNAS_CANONICAS + ["_Empresa_Norm"])
    else:
        df_proyectos_unicos = deduplicar_proyectos(df_filtrado, stats, logger)

    df_ranking = generar_ranking_constructoras(df_proyectos_unicos, stats, logger)
    exportar_excel(df_proyectos_unicos, df_ranking, ARCHIVO_SALIDA, logger)

    duracion = time.perf_counter() - inicio
    logger.info("======================================================================")
    logger.info("RESUMEN DE EJECUCIÓN ETL (%.2f segundos)", duracion)
    logger.info("  - Recursos detectados / descargados : %d / %d", stats.archivos_detectados, stats.archivos_descargados)
    logger.info("  - Archivos procesados / con error   : %d / %d", stats.archivos_procesados, stats.archivos_con_error)
    logger.info("  - Filas brutas leídas               : %d", stats.filas_leidas_brutas)
    logger.info("  - Filas sin constructora descartadas: %d", stats.filas_sin_constructora)
    logger.info("  - Anomalías (m² / monto / fecha)    : %d / %d / %d", stats.anomalias_metros, stats.anomalias_monto, stats.anomalias_fecha)
    logger.info("  - Descartadas por año (< %d)      : %d", AÑO_MINIMO, stats.filas_descartadas_anio)
    logger.info("  - Descartadas por área (< %.0f m²)  : %d", MIN_METROS, stats.filas_descartadas_metros)
    logger.info("  - Duplicados eliminados             : %d", stats.duplicados_eliminados)
    logger.info("  - Proyectos B2B exportados          : %d", stats.filas_finales_proyectos)
    logger.info("  - Constructoras en Ranking          : %d", stats.total_constructoras_ranking)
    logger.info("  - Salida Excel                      : %s", ARCHIVO_SALIDA)
    logger.info("======================================================================")
    return 0


if __name__ == "__main__":
    sys.exit(ejecutar_pipeline())
