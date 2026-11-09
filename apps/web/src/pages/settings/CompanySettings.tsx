import { CompanySettingsView } from '@pos/ui'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../../platform/AuthProvider'
import { sessionController } from '../../platform/session'
import type { PatchBusinessInput } from '@pos/contracts'

export default function CompanySettings() {
  const auth=useAuth()
  const queries=useQueryClient()
  const businessId=auth.context?.businessId??null
  const catalogs=useQuery({queryKey:['business-catalogs',auth.context?.userId],queryFn:sessionController.businessCatalogs,staleTime:300000,retry:false,refetchOnWindowFocus:false})
  const profile=useQuery({queryKey:['business-profile',auth.context?.userId,businessId],queryFn:()=>sessionController.businessProfile(businessId!),enabled:!!businessId,retry:false,refetchOnWindowFocus:false})
  const error=(catalogs.data?null:catalogs.error)??(profile.data?null:profile.error)
  if(error)return <div role="alert" className="p-6 space-y-3"><p>{error.message}</p><button type="button" onClick={()=>{void catalogs.refetch();if(businessId)void profile.refetch()}}>Try again</button></div>
  if(!catalogs.data||(businessId&&!profile.data))return <div role="status" className="p-6">Loading business settings…</div>
  return <CompanySettingsView key={businessId??'account'} integration={{
    profile:profile.data?.business??null,catalogs:catalogs.data,canEdit:auth.context?.role==='owner',
    save:async(input:PatchBusinessInput)=>{
      const result=await sessionController.saveBusinessProfile(businessId!,input)
      queries.setQueryData(['business-profile',auth.context?.userId,businessId],result)
      return result.business
    },
    reload:async()=>{const result=await profile.refetch();if(result.error)throw result.error;return result.data!.business},
  }} />
}
