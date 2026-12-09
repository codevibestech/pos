import { ConnectedBarcodePrinting } from '@pos/ui/printing-workspace'
import { useAuth } from '../auth/AuthProvider.tsx'
import { readBusiness } from '../auth/session.ts'
import { readBarcodePrintSettings } from './barcodePrintSettings.ts'
export default function BarcodePrinting(){const {context,session}=useAuth();if(!context?.businessId)return null;const scope={userId:context.userId,businessId:context.businessId};return <ConnectedBarcodePrinting {...scope} businessName={session?.businesses.find(row=>row.id===scope.businessId)?.name??'My Business'} settings={readBarcodePrintSettings(scope.businessId)} itemsPath="/app/home/items" loadItems={async()=>(await readBusiness(scope,api=>api.inventory.listItems())).items}/>;}
