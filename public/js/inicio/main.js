import { inicializarNavegacion } from "../compartido/navegacion.js";
import { inicializarTema } from "../compartido/tema.js";
import { iniciarBannerHorario } from '../compartido/horario-banner.js';
import { actualizarEnlaceSesionHeader } from '../compartido/carrito.js';

inicializarTema();
inicializarNavegacion();
iniciarBannerHorario();
actualizarEnlaceSesionHeader();