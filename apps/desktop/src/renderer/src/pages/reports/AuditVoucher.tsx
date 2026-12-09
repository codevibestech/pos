import {AuditVoucherView} from '@pos/ui';
import {useLocation,useParams} from 'react-router-dom';
import SalesInvoiceDetail from '../SalesInvoiceDetail';
export default function AuditVoucher(){const {state}=useLocation(),{activityId}=useParams();return state?.salesInvoice===true?<SalesInvoiceDetail auditInvoiceId={activityId}/>:<AuditVoucherView/>;}
