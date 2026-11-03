export const MILESTONE_TEMPLATES = [
 { id: 'thanks', label: 'Hey, {{MilestoneMessage}} with {{YourBusinessName}} — thank you, {{PartyName}}! 🎉 {ViewInvoiceLink}', preview: 'Hey, Half-century! 50 invoices with Example Business — thank you, Sample Party! 🎉 <View Invoice>' },
 { id: 'together', label: 'That’s {{Milestone}} invoice(s) together 🙏 Ready for many more? {ViewInvoiceLink}', preview: 'That’s 50 invoices together 🙏 Ready for many more? <View Invoice>' },
 { id: 'achievement', label: 'We just hit the {{Milestone}} invoice(s) mark! 🏆 {ViewInvoiceLink}', preview: 'We just hit the 50 invoice mark! 🏆 <View Invoice>' },
] as const
export const BIRTHDAY_TEMPLATES = [
 { id: 'smiles', label: 'Happy Birthday, {{Party Name}}! 🎂 Wishing you success & smiles.', preview: 'Happy Birthday, Sample Party! 🎂 Wishing you success & smiles.' },
 { id: 'journey', label: 'Many happy returns 🎂, {{Party Name}} thanks for being part of our journey!', preview: 'Many happy returns 🎂, Sample Party thanks for being part of our journey!' },
 { id: 'business', label: 'Birthday wishes from {{YourBusinessName}} enjoy your day 🥳!', preview: 'Birthday wishes from Example Business, enjoy your day 🥳!' },
] as const
