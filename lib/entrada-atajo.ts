/**
 * Qué trae una petición a /api/quick-add, venga como venga.
 *
 * La automatización de iOS que reenvía el SMS del banco es la razón de ser de
 * este archivo. Configurarla tiene que costar lo mínimo: pegar una dirección
 * que ya lleva el token, elegir POST y poner el mensaje como cuerpo. Nada de
 * cabeceras. Eso obliga al servidor a ser tolerante con lo que llega:
 *
 *  · Atajos manda el cuerpo «Archivo» con el tipo que le parece: text/plain,
 *    application/octet-stream o ninguno. Da igual: el texto es el mensaje.
 *  · Si alguien elige «JSON» o «Formulario» y le pone a la clave el nombre que
 *    se le ocurre («Mensaje», «sms», «Contenido»), también vale: se buscan los
 *    nombres conocidos y, si no hay ninguno, se toma el texto más largo.
 *  · El token puede ir en la dirección (?token=…), en el cuerpo o en la
 *    cabecera Authorization. Lo resuelve la ruta.
 *
 * Vive aparte de la ruta para poder probarlo sin servidor ni Supabase.
 */

export interface Entrada {
  token?: string
  /** Texto crudo del SMS, del correo o de la factura. */
  texto?: string
  amount?: number | string
  type?: string
  category?: string
  description?: string
  merchant?: string
  currency?: string
  /** Nombre de la cuenta o su id. */
  account?: string
  /** Día del movimiento, «2026-09-16». Por defecto, ahora. */
  date?: string
  /** Referencia del origen, para no anotar dos veces lo mismo. */
  id?: string
}

type Campo = keyof Entrada

/** Los nombres que se aceptan para cada campo, en minúsculas y sin tildes. */
const ALIAS: Record<Campo, string[]> = {
  token: ['token'],
  texto: ['texto', 'text', 'mensaje', 'message', 'sms', 'body', 'cuerpo', 'contenido', 'content', 'contenido del mensaje', 'entrada del atajo', 'shortcut input'],
  amount: ['amount', 'monto', 'valor'],
  type: ['type', 'tipo'],
  category: ['category', 'categoria'],
  description: ['description', 'descripcion', 'nota'],
  merchant: ['merchant', 'comercio'],
  currency: ['currency', 'moneda'],
  account: ['account', 'cuenta'],
  date: ['date', 'fecha'],
  id: ['id'],
}

const CAMPOS = Object.keys(ALIAS) as Campo[]

const clave = (k: string) =>
  k.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

/** Quita la marca BOM y los espacios de los extremos. */
const limpiar = (t: string) => t.replace(/^﻿/, '').trim()

/**
 * Pasa un objeto con claves cualesquiera a una Entrada.
 *
 * Si no aparece ningún campo con nombre conocido que diga qué se gastó (ni
 * texto ni monto), el texto más largo del objeto se toma como el mensaje: es
 * lo que pasa cuando alguien arma el formulario en Atajos y llama a la clave
 * de otra forma.
 */
export function normalizarObjeto(obj: Record<string, unknown>): Entrada {
  const salida: Entrada = {}
  const sueltos: string[] = []

  for (const [k, v] of Object.entries(obj)) {
    if (v === null || v === undefined) continue
    const valor = typeof v === 'string' ? limpiar(v) : typeof v === 'number' ? String(v) : null
    if (valor === null || valor === '') continue
    const campo = CAMPOS.find((c) => ALIAS[c].includes(clave(k)))
    if (campo) {
      if (salida[campo] === undefined) (salida as Record<string, string>)[campo] = valor
    } else {
      sueltos.push(valor)
    }
  }

  if (!salida.texto && salida.amount === undefined && sueltos.length > 0) {
    salida.texto = sueltos.reduce((a, b) => (b.length > a.length ? b : a))
  }
  return salida
}

/** Los campos que vienen en la dirección (?token=…&account=Nequi). */
export function entradaDeUrl(url: string): Entrada {
  const p = new URL(url).searchParams
  const obj: Record<string, string> = {}
  p.forEach((v, k) => { obj[k] = v })
  const salida: Entrada = {}
  for (const [k, v] of Object.entries(obj)) {
    const campo = CAMPOS.find((c) => ALIAS[c].includes(clave(k)))
    const valor = limpiar(v)
    if (campo && valor && salida[campo] === undefined) {
      (salida as Record<string, string>)[campo] = valor
    }
  }
  return salida
}

/**
 * Interpreta el cuerpo crudo según lo que parezca, no solo según la cabecera.
 *
 * El orden importa: primero JSON si lo es (aunque la cabecera diga otra cosa),
 * luego formulario si la cabecera lo dice, y si no, el cuerpo entero es el
 * mensaje. Un SMS nunca empieza por «{», así que no hay confusión posible.
 */
export function entradaDeTexto(crudo: string, contentType = ''): Entrada {
  const texto = limpiar(crudo)
  if (!texto) return {}

  if (texto.startsWith('{') || texto.startsWith('"')) {
    try {
      const datos: unknown = JSON.parse(texto)
      if (typeof datos === 'string') return datos.trim() ? { texto: limpiar(datos) } : {}
      if (datos && typeof datos === 'object' && !Array.isArray(datos)) {
        return normalizarObjeto(datos as Record<string, unknown>)
      }
    } catch { /* no era JSON: sigue como texto */ }
  }

  if (contentType.toLowerCase().includes('application/x-www-form-urlencoded')) {
    const obj: Record<string, string> = {}
    new URLSearchParams(texto).forEach((v, k) => { obj[k] = v })
    return normalizarObjeto(obj)
  }

  return { texto }
}

/**
 * Lee el cuerpo de un POST. Lo que diga el cuerpo pisa lo que diga la
 * dirección, campo por campo: la dirección del SMS lleva el token y quizá la
 * cuenta fija; el cuerpo, el mensaje.
 */
export async function entradaDePost(request: Request): Promise<Entrada> {
  const tipo = request.headers.get('content-type') ?? ''
  let cuerpo: Entrada

  if (tipo.toLowerCase().includes('multipart/form-data')) {
    const obj: Record<string, string> = {}
    for (const [k, v] of (await request.formData()).entries()) {
      // Un «Archivo» dentro del formulario llega como archivo: se lee su texto.
      obj[k] = typeof v === 'string' ? v : await v.text()
    }
    cuerpo = normalizarObjeto(obj)
  } else {
    cuerpo = entradaDeTexto(await request.text(), tipo)
  }

  const desdeUrl = entradaDeUrl(request.url)
  const combinada: Entrada = { ...desdeUrl }
  for (const c of CAMPOS) {
    if (cuerpo[c] !== undefined) (combinada as Record<string, unknown>)[c] = cuerpo[c]
  }
  return combinada
}
