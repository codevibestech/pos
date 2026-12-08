import {ConnectedPrintSettings} from '@pos/ui/printing-workspace'
import {useAuth} from '../auth/AuthProvider.tsx'
import {readBusiness} from '../auth/session.ts'
import {readBarcodePrintSettings,saveBarcodePrintSettings} from '../inventory/barcodePrintSettings.ts'
export default function PrintSettings(){const {context,session}=useAuth();if(!context?.businessId)return null;const scope={userId:context.userId,businessId:context.businessId};return <ConnectedPrintSettings key={scope.userId+':'+scope.businessId} {...scope} businessName={session?.businesses.find(row=>row.id===scope.businessId)?.name??'My Business'} initial={readBarcodePrintSettings(scope.businessId)} loadSettings={async()=>(await readBusiness(scope,api=>api.itemSettings.current())).itemSettings} save={value=>saveBarcodePrintSettings(scope.businessId,value)}/>;}
