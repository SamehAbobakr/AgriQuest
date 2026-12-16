import { onRequestPost as __api_upload_js_onRequestPost } from "C:\\Users\\Sameh\\Desktop\\شركة\\agriquest-phase12-header-fix\\agriquest\\functions\\api\\upload.js"
import { onRequestGet as __verify__code__js_onRequestGet } from "C:\\Users\\Sameh\\Desktop\\شركة\\agriquest-phase12-header-fix\\agriquest\\functions\\verify\\[code].js"

export const routes = [
    {
      routePath: "/api/upload",
      mountPath: "/api",
      method: "POST",
      middlewares: [],
      modules: [__api_upload_js_onRequestPost],
    },
  {
      routePath: "/verify/:code",
      mountPath: "/verify",
      method: "GET",
      middlewares: [],
      modules: [__verify__code__js_onRequestGet],
    },
  ]