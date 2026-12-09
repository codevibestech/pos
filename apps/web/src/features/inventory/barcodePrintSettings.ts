import {readBarcodePreferences as read,saveBarcodePreferences as save} from '@pos/api-client'
import type {BarcodePrintSettings} from '@pos/contracts'
export const readBarcodePrintSettings=(businessId:string)=>read(localStorage,businessId)
export const saveBarcodePrintSettings=(businessId:string,settings:BarcodePrintSettings)=>save(localStorage,businessId,settings)
