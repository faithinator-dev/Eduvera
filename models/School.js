const mongoose=require("mongoose");
const allocationSchema=new mongoose.Schema({featureId:{type:String,required:true},featureName:{type:String,required:true},amount:{type:Number,required:true,min:0}},{_id:false});
const schoolSchema=new mongoose.Schema({
 name:{type:String,required:true,trim:true},slug:{type:String,required:true,unique:true,lowercase:true,trim:true},subdomain:{type:String,lowercase:true,trim:true,match:/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/,unique:true,sparse:true},portalSettings:{homepageMode:{type:String,enum:["website","portal-only"],default:"website"},welcomeTitle:{type:String,trim:true,default:""},welcomeMessage:{type:String,trim:true,default:""}},email:{type:String,required:true,lowercase:true,trim:true},
 phone:{type:String,trim:true},address:{type:String,trim:true},country:{type:String,default:"Nigeria",trim:true},state:{type:String,trim:true},logo:{type:String,default:""},
 imageStorage:{usedBytes:{type:Number,default:0,min:0},quotaBytes:{type:Number,default:26214400,min:1048576}},
 status:{type:String,enum:["active","suspended","pending"],default:"active"},
 subscription:{plan:{type:String,enum:["starter","growth","professional","custom","enterprise"],default:null},status:{type:String,enum:["pending","active","expired","cancelled","trial"],default:"pending"},billingInterval:{type:String,enum:["monthly","annual"],default:null},periodStart:{type:Date,default:null},periodEnd:{type:Date,default:null},lastPaymentAt:{type:Date,default:null},lastPaymentReference:{type:String,default:""},cancelAtPeriodEnd:{type:Boolean,default:false},featureIds:{type:[String],default:[]},featureAllocations:{type:[allocationSchema],default:[]},customMonthlyPriceNgn:{type:Number,default:null,min:0}},
 academicSession:{name:{type:String,default:"2026/2027"},startDate:Date,endDate:Date},
 timetableSettings:{schoolDays:{type:[String],default:()=>["monday","tuesday","wednesday","thursday","friday"]}},
 academicSettings:{gradingScale:{type:[{grade:{type:String,required:true,trim:true},minScore:{type:Number,required:true,min:0,max:100},remark:{type:String,required:true,trim:true}}],default:undefined}}
},{timestamps:true});
module.exports=mongoose.model("School",schoolSchema);
