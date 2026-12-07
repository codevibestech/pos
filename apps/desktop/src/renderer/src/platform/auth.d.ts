export declare const desktopAuth: {
    config: () => Promise<{
        method: "password" | "otp";
        registrationEnabled: boolean;
    }>;
    restore: () => Promise<import("@pos/contracts").SessionContextSnapshot | null>;
    login: (input: {
        phone: string;
        password: string;
        deviceId?: string | undefined;
        deviceLabel?: string | undefined;
        platform?: "android" | "ios" | "windows" | "web" | undefined;
    }) => Promise<void>;
    register: (input: {
        code: string;
        phone: string;
        business: {
            id: string;
            name: string;
            gstin?: string | undefined;
            stateCode?: number | undefined;
        };
        password: string;
        name?: string | undefined;
        deviceId?: string | undefined;
        deviceLabel?: string | undefined;
        platform?: "android" | "ios" | "windows" | "web" | undefined;
    }) => Promise<void>;
    requestRegistrationOtp: (phone: string) => Promise<void>;
    requestOtp: (phone: string) => Promise<void>;
    verifyOtp: (phone: string, code: string) => Promise<void>;
    switchBusiness: (businessId: string) => Promise<void>;
    businessCatalogs: () => Promise<{
        version: 1;
        businessTypes: {
            label: string;
            id: string;
        }[];
        industryTypes: {
            label: string;
            id: string;
        }[];
        registrationTypes: {
            label: string;
            id: string;
        }[];
    }>;
    businessProfile: (businessId: string) => Promise<{
        business: {
            pincode: string | null;
            city: string | null;
            id: string;
            name: string;
            phone: string | null;
            gstin: string | null;
            email: string | null;
            customFields: {
                label: string;
                value: string;
                id: string;
            }[];
            version: number;
            stateCode: number | null;
            billingAddress: string | null;
            gstRegistered: boolean | null;
            panNumber: string | null;
            businessTypes: string[];
            industryType: string | null;
            registrationType: string | null;
            updatedAt: string;
            updatedByUserId: string | null;
        };
    }>;
    saveBusinessProfile: (businessId: string, input: {
        mutationId: string;
        baseVersion: number;
        changes: {
            pincode?: string | null | undefined;
            city?: string | null | undefined;
            name?: string | undefined;
            phone?: string | null | undefined;
            gstin?: string | null | undefined;
            email?: string | null | undefined;
            customFields?: {
                label: string;
                value: string;
                id: string;
            }[] | undefined;
            stateCode?: number | undefined;
            billingAddress?: string | null | undefined;
            gstRegistered?: boolean | null | undefined;
            panNumber?: string | null | undefined;
            businessTypes?: ("retailer" | "wholesaler" | "distributor" | "manufacturer" | "services")[] | undefined;
            industryType?: "accounting-and-financial-services" | "agriculture" | "automobile" | "battery" | "broadband-cable-internet" | "building-material-and-construction" | "cleaning-and-pest-control" | "consulting" | "dairy-milk" | "doctor-clinic-hospital" | "education-schooling-coaching" | "electrical-works" | "electronics" | "engineering" | "event-planning-and-management" | "fmcg" | "fitness-gym-and-spa" | "footwear" | "fruits-and-vegetables" | "furniture" | "garment-clothing" | "general-store-kirana" | "gift-shop" | "hardware" | "home-services" | "hotels-and-hospitality" | "information-technology" | "interiors" | "jewellery" | "liquor" | "machinery" | "meat" | "medical-devices" | "medicine-pharma" | "mobile-and-accessories" | "oil-and-gas" | "opticals" | "other-services" | "others" | "packaging" | "paints" | "photography" | "plywood" | "printing" | "real-estate-rentals-and-lease" | "restaurants-cafe-catering" | "safety-equipments" | "salon" | "scrap" | "service-centres" | "sports-equipments" | "stationery" | "tailoring-boutique" | "textiles" | "tiles-sanitary-ware" | "tours-and-travel" | "transport-and-logistics" | "utensils" | null | undefined;
            registrationType?: "private-limited-company" | "public-limited-company" | "partnerships-firm" | "limited-liability-partnership" | "one-person-company" | "sole-proprietorship" | "section-8-company" | "business-not-registered" | null | undefined;
        };
    }) => Promise<{
        business: {
            pincode: string | null;
            city: string | null;
            id: string;
            name: string;
            phone: string | null;
            gstin: string | null;
            email: string | null;
            customFields: {
                label: string;
                value: string;
                id: string;
            }[];
            version: number;
            stateCode: number | null;
            billingAddress: string | null;
            gstRegistered: boolean | null;
            panNumber: string | null;
            businessTypes: string[];
            industryType: string | null;
            registrationType: string | null;
            updatedAt: string;
            updatedByUserId: string | null;
        };
    }>;
    businessCreationDraft: () => Promise<{
        id: string;
        name: string;
        industry: string;
        mutationId: string;
        registration: string;
        businessType: string;
    } | null>;
    completeBusinessCreation: (input: {
        id: string;
        name: string;
        industry: string;
        mutationId: string;
        registration: string;
        businessType: string;
    }) => Promise<void>;
    partyRequest: (scope: import("@pos/api-client").PartyWorkspaceScope, operation: "summary" | "list" | "create" | "balance" | "archive" | "createCategory" | "get" | "patch" | "createOpeningEntry" | "restore" | "bankDetails" | "setBankDetails" | "listCategories" | "renameCategory" | "archiveCategory" | "listFields" | "createField" | "renameField" | "archiveField", args: unknown[]) => Promise<unknown>;
    inventoryRequest: (scope: {
        userId: import("@pos/contracts").AccountContext["userId"];
        businessId: NonNullable<import("@pos/contracts").AccountContext["businessId"]>;
    }, operation: "transfer" | "listBatches" | "listSerials" | "balances" | "history" | "mutateBatch" | "restoreItem" | "createCategory" | "convertToBatch" | "updateCategory" | "listCategories" | "listItems" | "searchItems" | "listGodowns" | "itemActivity" | "itemSettings" | "itemPricing" | "listPricingParties" | "pricingParty" | "loadGodownStock" | "createItem" | "updateItem" | "removeItem" | "saveItemSettings" | "createGodown" | "patchGodown" | "openingStock" | "adjustStock" | "postSerialOpening" | "patchItemPricing" | "putItemPartyPrice" | "deleteItemPartyPrice" | "transferBatch", args: unknown[]) => Promise<unknown>;
    logout: () => Promise<boolean>;
    observe(listener: (change: {
        signedOut?: boolean;
        expired?: boolean;
        background?: boolean;
        error?: string;
    }) => void): () => void;
};
